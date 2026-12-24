// Fields that ask an iPhone for a keypad without a key they need. There inputmode="numeric" is the ten digits and "decimal" the digits and one
// decimal sign: no minus, no colon, no slash, no letters, and no way to a fuller keyboard.
//   node .claude/skills/free-choice/probes/keypad.mjs [--tools] [id ...]
// Each such field is given a plain value and one the keypad cannot type; listed is what the page takes without an error and answers differently to,
// with what its message says. It sees the fields of the page as it opens, hidden ones too, not those a page makes later (then: grep inputmode).
// It cannot tell a value that is understood from one that is cut down: read the field's code before you change it.
import {pages, each} from './site.mjs';

const TRY = {minus: ['5', '-5'], clock: ['1', '1:30'], fraction: ['3', '3/4'], point: ['2', '2.5']};
const list = pages(undefined, /inputmode|inputMode/), out = {};
await each(list, async (page, id) => {
    const rows = await page.evaluate(async TRY => {
        const wait = ms => new Promise(go => setTimeout(go, ms)), rows = [];
        const NO = /must|at least|cannot|can’t|can't|only|not a |not read|isn’t|above|between|enter |positive|zero|more than|whole number|did not|didn’t|unknown|try /i;
        const fields = [...document.querySelectorAll('input,textarea')].filter(e => /^(numeric|decimal)$/.test(e.inputMode) && !(e.type === 'number' && +e.min >= 0 && e.min !== ''));
        for (const e of fields.slice(0, 14)) {
            const start = e.value, said = () => (e.getAttribute('aria-describedby') || '').split(' ').map(x => document.getElementById(x)?.textContent || '').join(' ').trim();
            const rest = () => [...document.querySelectorAll('output,input,svg text,code,pre,[aria-live],b,strong')].filter(x => x !== e).slice(0, 400).map(x => x.value ?? x.textContent).join('|');
            const put = async v => {
                e.focus({preventScroll: true}); e.value = v; e.dispatchEvent(new InputEvent('input', {bubbles: true, data: v})); await wait(130);
                const r = {bad: e.getAttribute('aria-invalid') === 'true', said: said(), rest: rest()};
                e.dispatchEvent(new Event('change', {bubbles: true})); e.blur(); await wait(30);
                return {...r, after: e.value};
            };
            const got = [];
            for (const [name, [plain, other]] of Object.entries(TRY)) {
                if (name === 'point' && e.inputMode === 'decimal') continue;
                const a = await put(plain), b = await put(other);
                if (b.bad || (NO.test(b.said) && b.said !== a.said) || b.after === a.after || (b.rest === a.rest && b.after !== other)) continue;
                got.push(`${name} -> ${b.after}${b.said && b.said !== a.said ? ` (${b.said.slice(0, 50)})` : ''}${b.rest === a.rest ? ' [no effect]' : ''}`);
            }
            await put(start);
            const label = e.labels?.[0]?.textContent || e.getAttribute('aria-label') || e.placeholder || '';
            if (got.length) rows.push(`   ${e.id || Object.values(e.dataset)[0] || e.className} [${e.inputMode}] "${label.replace(/\s+/g, ' ').trim().slice(0, 34)}"${e.dataset.keys ? ` has the keys ${e.dataset.keys}` : ''}: ${got.join('; ')}`);
        }
        return rows;
    }, TRY);
    if (rows.length) out[id] = rows;
});
for (const [id, rows] of Object.entries(out).sort()) console.log([id, ...rows].join('\n'));
console.log(`${list.length} pages with such a field, ${Object.keys(out).length} of them may take what it cannot type`);
