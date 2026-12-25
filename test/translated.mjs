// A page read through the browser's translator keeps what must stay as it is.
//   node test/translated.mjs                    # every page of the catalogue (about a minute)
//   node test/translated.mjs wordle json_formatter
//   node test/translated.mjs --show             # also list what the rules below found marked
//   SITE=/path/to/another/checkout node test/translated.mjs
//
// Chrome, Edge and Safari offer to translate a page in a foreign language, and many people have that on for good. The translator
// takes every text for prose: the typing test showed "Jedoch" and waited for "however", the I on the keyboards of the word games
// became "Ich", JSON keys, CSS and SQL came out in German, [A-Z] in a regular expression lost its dash, and $1,580.17 on its own
// turned into 1.580,17 €; in Russian the queen of a deck became "В", which is the jack. The cure is translate="no" on the element that holds such text, or el.translate = false in a script;
// everything inside inherits it. The words around it stay translatable, so never put it on a whole page or on a label, and not on an
// amount in the middle of a sentence: the translator gets that one right, and a mark makes it lose the spaces and the word order.
//
// Four rules, asked of the browser itself (HTMLElement.translate, which knows about inheritance):
//   code      <pre>, and what holds CodeMirror
//   editable  contenteditable: the translator would write into what the visitor writes
//   letter    a visible A or I that stands alone: a key, a tile, a numeral
//   money     a visible amount with a currency sign that stands alone, outside any sentence, in the tools
// and KEEP, the places on a page the rules cannot know: words to type, output to copy, the visitor's own text.
// Google leaves <code>, <kbd>, <samp> and the text of an SVG alone (seen on every page with them, December 2026), so they need no mark.
// What the real translator does to a page shows .claude/skills/free-choice/probes/translated.mjs. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = process.env.SITE || fileURLToPath(new URL('..', import.meta.url));
const show = process.argv.includes('--show'), names = process.argv.slice(2).filter(a => !a.startsWith('--'));

const KEEP = {
    hangman: '#word, #keys', monkeytype: '#words, #missed', typing_game: '#text', word_search: '#letters, #list, #readText', alphabet: '#big, #queue, #rows, #time',
    wordle: '#board, #kbd, #stampBig', word_rain: '#kb', dead_letter: '#msg, #keys', bingo: '#board, .hdr', rack: '#board, #rack', chess: '#squares, #stripMoves, #sheetMoves',
    url_encoder: '#out, #partsT', regex_tester: '#regex, #test-text, #fl, #replace-output, #code, #matches-list, #explanation code, #sheet-in code', regexpress: '#regexDisplay, #matchDisplay',
    hash_generator: '#rows', html_entities_converter: 'td.code', json_formatter: '#rows, #peek', css_gradient_generator: '#hl', seo_meta_tag_generator: '#pvbody',
    javascript_snippet_runner: '#out', css_grid_generator: '#ed .area', css_flexbox_generator: 'label[for=direction], label[for=rowGap]', css_filter_playground: '#code',
    css_cursor_playground: '.kn', css_unit_converter: '#num, #rows, #sout', easing_editor: '#css, #cssFull', code_case_converter: '#list-code, #list-text', online_text_case_converter: '.txt',
    favicon_generator: '#files', character_map_explorer: '#tile, #fmtMain, #fmtMore', interactive_periodic_table: '.cell .sym', number_to_words_converter: '#output, #formattedNumber',
    e_number_converter: '#q, .num, #out-game, #out-aa, #ref tr:first-child td:nth-child(3)', mojibake_fixer: '#hl, #out', solitaire: '.face .r', freecell: '.ix', spider_solitaire: '.face .r', wordle_helper: '#grid, #cands, .sugg .word', keyboard_tester: '#glyph, #kb, #log',
    morse_code_translator: '#keys, #chart, #cells', letter_frequency_counter: '#cols, #tbody', file_renamer: '.names, .tok', html_link_extractor: '#list .u', password_strength_checker: '#parts .tok',
    image_color_extractor: '#list .code, #out', color_picker: '#fmts .val, #bigHex', online_color_palette_generator: '#palette .hex', unix_converter: '#codeOut', chord_identifier: '#name, #tones',
    code_diff: '#out', csv_json_converter: '#out, #tablewrap', markdown_table_generator: '#grid, #out, #view', markdown_converter: '#source, #editor', paste_table: '#paste-area', html_tag_stripper: '#out',
    sensitive_data_redactor: '#preview', prompt_injection_sanitizer: '#doc', invisible_character_inspector: '#reveal', gptranslator: '#out, #altsList', grammar_check: '#mirror', ai_text_naturalizer: '#out',
    verbose_o_matic: '#result', online_word_scrambler: '#result', palindrome_checker: '#back', zalgo_text_generator: '#out', text_to_speech: '#page', synonym_finder: '.words .w, #live', opposite_finder: '#result .chip',
    word_explainer: '.hw, .rel a', descriptocraft: '#res [data-copy]', name_generator: '#list .who', online_business_card_maker: '#cards', invoice_generator: '#pages, #figVal, #dockVal', tip_calculator: '#hero, #v0',
    loan_calculator: '#big, #k1', hourly_rate_calculator: '#big', cribwork: '#cands', online_notepad: '#body, #notes'
};
// <pre> that holds sentences for people
const PROSE = {css_keyframe_editor: '#supportOut', contents_may_vary: '#dErr'};

// A lone letter that only labels a control: text size, opacity, picture A and B, a shortcut
const LABEL = {epub_reader: '.range-label', speed_reading_trainer: '#smaller, #larger', todo_list: '.kbd', image_comparison_slider: 'i', unix_converter: '.tag', color_picker: 'label', chord_identifier: '#words b', online_webcam_filters: 'b', checkers: '.avatar .face'};

const pages = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8')).map(e => ({id: e.id, kind: k, path: e.url.split('?')[0]})))
    .filter(e => (!names.length || names.includes(e.id)) && existsSync(join(ROOT, e.path)));
const unknown = Object.keys(KEEP).filter(id => !names.length && !pages.some(p => p.id === id));
if (unknown.length) { console.log('KEEP names pages that are not there: ' + unknown.join(', ')); process.exitCode = 1; }

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`;

const look = ({keep, prose, label, tool}) => {
    const bad = [], good = [], seen = new Set();
    const name = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : e.classList[0] ? '.' + e.classList[0] : '');
    const check = (rule, e) => {
        if (e.translate === false) { good.push(rule + ' ' + name(e)); return; }
        const at = `${rule}: ${e.parentElement ? name(e.parentElement) + ' > ' : ''}${name(e)} "${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}"`;
        if (!seen.has(at)) { seen.add(at); bad.push(at); }
    };
    for (const e of document.querySelectorAll('pre, .CodeMirror')) if (!(prose && e.matches(prose))) check('code', e);
    for (const e of document.querySelectorAll('[contenteditable]:not([contenteditable=false])')) check('editable', e);
    // inside a sentence the translator gets amounts right, and a mark there tears the sentence apart
    const amid = e => [e.previousSibling, e.nextSibling].some(n => n && n.nodeType === 3 && /[\p{L}]/u.test(n.data));
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; n = walk.nextNode();) {
        const t = n.data.trim(), e = n.parentElement;
        if (e.ownerSVGElement || /^(SCRIPT|STYLE|TEXTAREA|OPTION|NOSCRIPT|TITLE|CODE|KBD|SAMP)$/i.test(e.tagName) || !e.getClientRects().length || e.textContent.trim() !== t) continue;
        if (/^[AI]$/.test(t)) { if (!(label && e.matches(label))) check('letter', e); }
        else if (tool && !amid(e) && /^[+−-]?[$€£]\s?\d[\d,.]*$/.test(t)) check('money', e);
    }
    const missing = [];
    for (const s of keep ? keep.split(/,\s*/) : []) {
        const all = document.querySelectorAll(s);
        if (!all.length) missing.push(s);
        for (const e of all) check('keep', e);
    }
    return {bad, good: [...new Set(good)], missing};
};

const browser = await chromium.launch(), todo = [...pages], wrong = []; let marks = 0;
await Promise.all(Array.from({length: 6}, async () => {
    for (let p; p = todo.shift();) {
        const context = await browser.newContext({viewport: {width: 1000, height: 800}, locale: 'en-US'}), page = await context.newPage();
        await context.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
        try {
            await page.goto(base + p.path, {waitUntil: 'domcontentloaded', timeout: 30000});
            const ask = () => page.evaluate(look, {keep: KEEP[p.id], prose: PROSE[p.id], label: LABEL[p.id], tool: p.kind === 'tools'});
            await page.waitForTimeout(500);
            let r = await ask();
            for (let k = 0; r.missing.length && k < 12; k++) { await page.waitForTimeout(400); r = await ask(); }
            marks += r.good.length;
            for (const m of r.missing) r.bad.push(`keep: nothing on the page matches ${m}`);
            if (r.bad.length) wrong.push([p.path, r.bad]);
            if (show && r.good.length) console.log(p.id + ': ' + r.good.join(', '));
        } catch (e) { wrong.push([p.path, ['could not be opened: ' + e.message.split('\n')[0]]]); }
        await context.close();
    }
}));
await browser.close(); server.close();
for (const [path, bad] of wrong.sort()) console.log(`${path}\n  ${bad.slice(0, 8).join('\n  ')}${bad.length > 8 ? `\n  and ${bad.length - 8} more` : ''}`);
console.log(wrong.length ? `${wrong.length} of ${pages.length} pages have text a translator would spoil` : `ok: ${pages.length} pages, ${marks} places marked`);
if (wrong.length) process.exitCode = 1;
