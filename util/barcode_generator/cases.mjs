// Random codes of every kind, drawn by the core of tools/barcode_generator.html into one PDF, a page each. For judge.py.
//   node util/barcode_generator/cases.mjs <seed> <how many> <out without ending>
import {readFileSync, writeFileSync} from 'node:fs';
import vm from 'node:vm';
const box = vm.createContext({TextEncoder});
vm.runInContext(readFileSync(new URL('../../tools/barcode_generator.html', import.meta.url), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';globalThis.B = Barcode', box);
const B = box.B, [seed, count, out] = process.argv.slice(2);
let s = +seed;
const R = n => { s = s * 1103515245 + 12345 & 0x7fffffff; return Math.floor(s / 0x80000000 * n); };
const D = n => Array.from({length: n}, () => R(10)).join(''), checked = d => d + B.mod10(d), pick = (a, n) => Array.from({length: n}, () => a[R(a.length)]).join('');
const ascii = Array.from({length: 95}, (_, i) => String.fromCharCode(32 + i)).join('');
const make = {
    ean13: () => checked(D(12)) + ['', ' ' + D(2), ' ' + D(5)][R(3)], upca: () => checked(D(11)) + ['', ' ' + D(2), ' ' + D(5)][R(3)], ean8: () => checked(D(7)), upce: () => R(2) + D(6),
    isbn: () => checked('97' + (8 + R(2)) + D(9)) + ['', ' ' + D(5)][R(2)], code128: () => pick([ascii, ascii, '0123456789', '0123456789AB-', 'abcXYZ0123456789'][R(5)], 1 + R(24)).trim() || 'x',
    gs1: () => '(01)' + checked(D(13)) + ['', '(17)271231(10)' + pick('ABC123xyz-/', 1 + R(10)), '(10)' + pick('ABC123xyz-/', 1 + R(9)) + '(21)' + D(1 + R(9)), '(3103)' + D(6) + '(37)' + D(1 + R(6))][R(4)],
    code39: () => pick('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%', 1 + R(15)).trim() || 'X', itf14: () => checked(D(13)), itf: () => D(6 + 2 * R(6)), codabar: () => 'A' + pick('0123456789-$:/.+', 4 + R(10)) + 'B'};
const runs = m => m.match(/1+|0+/g).map(r => r.length.toString(16)).join(''), pages = [], cases = [];
for (let i = 0; i < +count; i++) {
    const type = Object.keys(make)[i % 11], raw = make[type](), r = B.read(raw, type);
    if (!r.ok) { cases.push({type, raw, error: r.error}); continue; }
    pages.push(B.draw(r, {x: B.snap(B.NOMINAL[type][0], [203, 300, 600][R(3)]), h: B.NOMINAL[type][1]}));
    cases.push({type, raw, value: r.value, addon: r.addon, long: type === 'upce' ? B.upceExpand(r.value) : '', runs: runs(r.modules)});
}
writeFileSync(out + '.pdf', await B.pdf(pages.length, i => pages[i]));
writeFileSync(out + '.json', JSON.stringify(cases));
