#!/usr/bin/env node
// Test suite for tools/expense_splitter.html (who owes who).
//
// The page promises that every cent is somewhere, that nobody is a whole cent off their exact share, that the payments
// settle everybody and cannot be fewer, and that a pasted chat is read right or visibly left out, never misread quietly.
// The logic is the page's DOM-free <script id="core">, run here in Node's vm. Shares are checked against a second,
// deliberately naive calculation in this file, payment counts against an exhaustive search over groupings.
//   amounts   what people type: either decimal separator, thousands, Swiss, Indian, Arabic-Indic and full-width digits,
//             currency signs, 1.234 as thousands, currencies with 0 and 3 decimals, plain reasons for what is refused
//   names     commas, "and", only spaces, repeats
//   split     hand-worked expenses: equal, some people, couples, parts, percent, own amounts with a rest, over and
//             under, refunds, exchange rates, paybacks, unfinished entries left out and reported
//   exact     4,000 random lists against the naive calculation: totals, whole cents, less than a cent off, balances sum to 0
//   settle    3,000 random balance sets: all settled, fewest payments (exhaustive), 16, 17 and 60 people, big sums, speed
//   paste     sentences, chat exports, tables, name first or last, "for Ben and Cleo", ambiguous lines left out, junk, 5,000 lines
//   link      pack/unpack round trip, hostile and broken input
//   page      (Chromium, needs `npx http-server -p 8099`) on a phone: example, start, add, live edit, unfinished entry,
//             mark paid, undo, late joiner, paste, link into a second browser, reload, no console errors, no request leaving the site
//
//   npm run test:expense-splitter                  # or: node test/expense_splitter.mjs
//   node test/expense_splitter.mjs settle paste    # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const PAGE = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'expense_splitter.html');
const ALL = ['amounts', 'names', 'split', 'exact', 'settle', 'paste', 'link', 'page'];
const picked = process.argv.slice(2), on = s => (picked.length ? picked : ALL).includes(s) && (console.log(`\n=== ${s} ===`), true);
let passes = 0, failures = 0;
const check = (ok, what, detail = '') => { if (ok) passes++; else if (++failures < 40) console.log(`  FAIL  ${what} ${detail}`); };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `\n          got  ${JSON.stringify(got)}\n          want ${JSON.stringify(want)}`);
const ctx = {module: {exports: {}}};
vm.runInNewContext(readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports;

let seed = 20261222; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const list = (names, items, cur = 'EUR') => ({name: '', cur, people: names.map((n, i) => (typeof n === 'string' ? {id: i + 1, n, w: ''} : {id: i + 1, ...n})), items: items.map((x, i) => ({id: i + 1, mode: 'equal', for: null, rate: '', v: {}, what: '', ...x}))});
const pays = r => r.payments.map(p => `${p.from}>${p.to}:${p.c}`);
const ABC = ['Anna', 'Ben', 'Cleo'];

if (on('amounts')) {
  const T = (s, want, dec) => { const r = C.parseAmount(s, dec); eq(r.error ? 'ERR' : r.empty ? 'EMPTY' : r.c, want, `amount ${JSON.stringify(s)} (${dec ?? 2})`); };
  for (const [s, w] of [['12.50', 1250], ['12,50', 1250], ['12.5', 1250], ['12', 1200], ['0', 0], ['.5', 50], ['5.', 500], ['1.234,50', 123450], ['1,234.50', 123450], ['1.234', 123400], ['1,234', 123400], ['1.234.567', 123456700],
    ['0.500', 50], ['12.500', 1250000], ['1 234,5', 123450], ['1\u00a0234,50', 123450], ['1\u202f234,50', 123450], ["1'234.50", 123450], ['1’234.50', 123450], ['1,23,456.70', 12345670], ['  7,5 ', 750], ['€12', 1200], ['12 €', 1200], ['EUR 12.50', 1250],
    ['12.50 euros', 1250], ['$1,000', 100000], ['US$ 5', 500], ['R$ 10', 1000], ['kr 45', 4500], ['5.-', 500], ['5,–', 500], ['-50', -5000], ['−3,20', -320], ['+4', 400], ['٣٤٫٥', 3450], ['١٬٢٣٤', 123400], ['１２．５', 1250], ['12.5000', 1250],
    ['', 'EMPTY'], ['   ', 'EMPTY'], [null, 'EMPTY'], ['abc', 'ERR'], ['12,5o', 'ERR'], ['1.2.3', 'ERR'], ['1,2,3', 'ERR'], ['1.23,456.7', 'ERR'], ['1e5', 'ERR'], ['--5', 'ERR'], ['.', 'ERR'], ['12.3456', 'ERR'], ['0.005', 'ERR'], ['99999999999999', 'ERR'], ['1000000000', 1e11], ['1000000000.01', 'ERR'], ['x'.repeat(1e5), 'ERR']]) T(s, w);
  T('1200', 1200, 0); T('1,200', 1200, 0); T('1.5', 'ERR', 0); T('12.00', 12, 0); T('1.234', 1234, 3); T('1,234.5', 1234500, 3); T('12.5', 12500, 3);
  check(C.parseAmount('1.234').note && !C.parseAmount('1.234,50').note, 'an ambiguous thousands reading is flagged');
  check(/not an amount/.test(C.parseAmount('12,5o').error) && C.parseAmount('z'.repeat(999)).error.length < 90, 'the reason is short and names the input');
  const F = s => { const r = C.parseFactor(s); return r.error ? 'ERR' : r.empty ? 'EMPTY' : `${r.n}/${r.d}`; };
  for (const [s, w] of [['1.5', '3/2'], ['0,92', '23/25'], ['33.3%', '333/10'], ['2x', '2/1'], ['', 'EMPTY'], ['0', '0/1'], ['-1', 'ERR'], ['a', 'ERR'], ['1.2.3', 'ERR']]) eq(F(s), w, `factor ${s}`);
}
if (on('names')) {
  for (const [s, w] of [['Tom, Lisa, Max', ['Tom', 'Lisa', 'Max']], ['Tom Lisa Max', ['Tom', 'Lisa', 'Max']], ['Tom, Anna Maria and Max', ['Tom', 'Anna Maria', 'Max']], ['Tom\nLisa', ['Tom', 'Lisa']], ['Tom & Lisa', ['Tom', 'Lisa']], [' ,, Tom ,', ['Tom']], ['Łukasz; 王芳; Åsa', ['Łukasz', '王芳', 'Åsa']], ['', []], ['...', []], ['🐻, Tom', ['🐻', 'Tom']], ['Tom, tom, Lisa', ['Tom', 'Lisa']]]) eq(C.parseNames(s).names, w, `names ${JSON.stringify(s)}`);
  eq(C.parseNames('Tom, tom').twice, ['tom'], 'a repeated name is reported');
}
if (on('split')) {
  const R = (names, items, cur) => C.compute(list(names, items, cur)), rows = r => r.rows.map(x => [x.paid, x.share, x.bal]);
  let r = R(ABC, [{by: 1, amt: '180'}, {by: 2, amt: '54.60'}, {by: 1, amt: '38'}, {by: 3, amt: '27', for: [1, 3]}]);
  // 272.60 / 3 = 90.8667 each, plus 13.50 for Anna and Cleo: 104.3667, 90.8667, 104.3667; the two cents over go to the first two
  eq(rows(r), [[21800, 10437, 11363], [5460, 9087, -3627], [2700, 10436, -7736]], 'the example, worked by hand'); eq(pays(r), ['3>1:7736', '2>1:3627'], 'and its payments');
  eq(pays(R(ABC, [{by: 1, amt: '30'}])), ['2>1:1000', '3>1:1000'], '30 between three');
  eq(rows(R(ABC, [{by: 1, amt: '10'}])).map(x => x[1]), [334, 333, 333], '10 between three: one cent goes somewhere');
  eq(rows(R(ABC, [{by: 1, amt: '10'}, {by: 1, amt: '10'}, {by: 1, amt: '10'}])).map(x => x[1]), [1000, 1000, 1000], 'three times 10 leaves no odd cents');
  eq(rows(R(ABC, [{by: 1, amt: '0.01'}])).map(x => x[1]), [1, 0, 0], 'one cent');
  eq(rows(R([{n: 'Pair', w: '2'}, 'Tom'], [{by: 2, amt: '90'}])).map(x => x[1]), [6000, 3000], 'a couple counts as 2');
  eq(rows(R([{n: 'Kid', w: '0,5'}, 'Tom'], [{by: 2, amt: '90'}])).map(x => x[1]), [3000, 6000], 'a child counts as 0.5');
  eq(rows(R([{n: 'X', w: 'abc'}, 'Tom'], [{by: 2, amt: '90'}])).map(x => x[1]), [4500, 4500], 'an unreadable weight counts as 1');
  eq(rows(R(ABC, [{by: 1, amt: '90', mode: 'parts', v: {1: '2', 2: '1'}}])).map(x => x[1]), [6000, 3000, 0], 'parts 2 : 1');
  eq(rows(R(ABC, [{by: 1, amt: '80', mode: 'parts', v: {1: '50%', 2: '37.5', 3: '12,5'}}])).map(x => x[1]), [4000, 3000, 1000], 'percent');
  eq(rows(R(ABC, [{by: 1, amt: '100', mode: 'exact', v: {1: '20'}}])).map(x => x[1]), [2000, 4000, 4000], 'the rest is shared');
  eq(rows(R(ABC, [{by: 1, amt: '100', mode: 'exact', v: {1: '20', 2: '30', 3: '50'}}])).map(x => x[1]), [2000, 3000, 5000], 'own amounts');
  eq(R(ABC, [{by: 1, amt: '100', mode: 'exact', v: {1: '20', 2: '30', 3: '40'}}, {by: 2, amt: '3'}]).skipped, [{id: 1, error: 'left', left: 1000}], '10 not given to anyone');
  eq(R(ABC, [{by: 1, amt: '100', mode: 'exact', v: {1: '120'}}]).skipped, [{id: 1, error: 'over', left: 2000}], '20 too much');
  eq(rows(R(ABC, [{by: 1, amt: '-30'}])), [[-3000, -1000, -2000], [0, -1000, 1000], [0, -1000, 1000]], 'a refund runs the other way');
  eq(rows(R(ABC, [{by: 1, amt: '-30', mode: 'exact', v: {2: '10'}}])).map(x => x[1]), [-1000, -1000, -1000], 'a refund with an own amount');
  eq(rows(R(ABC, [{by: 1, amt: '100', rate: '0,92'}])).map(x => x[1]), [3067, 3067, 3066], 'exchange rate'); eq(R(ABC, [{by: 1, amt: '10.01', rate: '0.5'}]).total, 501, 'a converted bill rounds half up');
  eq(rows(R(ABC, [{by: 1, amt: '100', rate: '0.5', mode: 'exact', v: {1: '20'}}])).map(x => x[1]), [1000, 2000, 2000], 'own amounts are in the bill’s currency');
  r = R(ABC, [{by: 1, amt: '30'}, {kind: 'back', by: 2, to: 1, amt: '10'}]); eq([r.total, r.count, r.backs, pays(r)], [3000, 1, 1, ['3>1:1000']], 'a payback settles and is not an expense');
  eq(R(ABC, [{by: 1, amt: '30'}, {kind: 'back', by: 2, to: 1, amt: '15'}]).rows.map(x => x.bal), [500, 500, -1000], 'too much paid back comes back');
  for (const [x, e] of [[{by: 0, amt: '5'}, 'by'], [{by: 9, amt: '5'}, 'by'], [{by: 1, amt: ''}, 'amt'], [{by: 1, amt: '0'}, 'amt'], [{by: 1, amt: 'x'}, 'amt'], [{by: 1, amt: '5', for: []}, 'for'], [{by: 1, amt: '5', mode: 'parts'}, 'for'], [{by: 1, amt: '5', rate: '0'}, 'rate'], [{by: 1, amt: '5', rate: 'x'}, 'rate'], [{by: 1, amt: '5', mode: 'exact', v: {2: 'x'}}, 'v2'], [{kind: 'back', by: 1, to: 1, amt: '5'}, 'to']]) { const l = list(ABC, [x]); eq(C.evalItem(l.items[0], l).field, e, `unfinished: ${JSON.stringify(x)}`); eq([C.compute(l).total, C.compute(l).skipped.length], [0, 1], 'left out and reported'); }
  eq(rows(R(ABC, [{by: 1, amt: '1000'}], 'JPY')).map(x => x[1]), [334, 333, 333], 'yen have no cents'); eq(R(ABC, [{by: 1, amt: '1.000'}], 'KWD').total, 1000, 'dinar have three decimals');
  const l = list(ABC, [{by: 1, amt: '100', mode: 'exact', v: {1: '20'}}, {by: 1, amt: '100'}]); eq([...C.itemCents(C.evalItem(l.items[1], l)).values()], [3334, 3333, 3333], 'one expense shown in cents adds up');
  const words = C.chatText(list(ABC, [{by: 1, amt: '30'}]), R(ABC, [{by: 1, amt: '30'}]), c => (c / 100).toFixed(2)); check(/Ben pays Anna 10\.00\nCleo pays Anna 10\.00/.test(words) && /Total 30\.00, 1 expense\n/.test(words), 'the text for the chat', words);
}
if (on('exact')) {
  const g = (a, b) => (b ? g(b, a % b) : a);
  let bad = '';
  for (let t = 0; t < 4000 && !bad; t++) {
    const n = int(2, 9), w = Array.from({length: n}, () => int(1, 3)), exact = Array(n).fill(0).map(() => [0n, 1n]), paid = Array(n).fill(0); let total = 0;
    const items = Array.from({length: int(1, 12)}, () => {
      const c = int(1, 200000) * (rnd() < 0.08 ? -1 : 1), by = int(1, n), all = rnd() < 0.5, f = all ? null : Array.from({length: n}, (_, i) => i + 1).filter(() => rnd() < 0.6), who = f && f.length ? f : Array.from({length: n}, (_, i) => i + 1), parts = rnd() < 0.3, v = {};
      const ws = who.map(i => (parts ? int(1, 7) : w[i - 1])); if (parts) who.forEach((i, k) => { v[i] = String(ws[k]); });
      const W = ws.reduce((a, b) => a + b); total += c; paid[by - 1] += c;
      who.forEach((i, k) => { const [a, b] = exact[i - 1]; exact[i - 1] = [a * BigInt(W) + BigInt(c) * BigInt(ws[k]) * b, b * BigInt(W)]; });
      return {by, amt: (c / 100).toFixed(2), for: f && f.length ? f : null, mode: parts ? 'parts' : 'equal', v};
    });
    const r = C.compute(list(w.map((x, i) => ({n: 'P' + i, w: String(x)})), items));
    if (r.total !== total || r.skipped.length) bad = 'total'; if (r.rows.reduce((s, x) => s + x.share, 0) !== total) bad = 'shares do not add up'; if (r.rows.reduce((s, x) => s + x.bal, 0) !== 0) bad = 'balances';
    r.rows.forEach((x, i) => { const [a, b] = exact[i], d = BigInt(x.share) * b - a; if (!((d < 0n ? -d : d) < b)) bad = `a share is a cent or more off, list ${t}`; if (x.paid !== paid[i] || !Number.isInteger(x.share)) bad = 'paid'; });
    const bal = r.rows.map(x => x.bal); for (const p of r.payments) { bal[p.from - 1] += p.c; bal[p.to - 1] -= p.c; if (p.c <= 0) bad = 'a payment of nothing'; } if (bal.some(Boolean)) bad = 'not settled';
  }
  check(!bad, '4,000 random lists', bad);
}
if (on('settle')) {
  // the most groups that sum to 0, by trying every way to put people into groups
  const most = a => { let best = 0; const go = (i, sums) => { if (i === a.length) { if (sums.every(s => s === 0)) best = Math.max(best, sums.length); return; } for (let k = 0; k < sums.length; k++) { sums[k] += a[i]; go(i + 1, sums); sums[k] -= a[i]; } sums.push(a[i]); go(i + 1, sums); sums.pop(); }; go(0, []); return best; };
  const settled = (b, p) => { const x = b.slice(); for (const q of p) { x[q.from] += q.c; x[q.to] -= q.c; if (!(q.c > 0) || b[q.from] >= 0 || b[q.to] <= 0) return false; } return x.every(v => v === 0); };
  let bad = 0;
  for (let t = 0; t < 3000; t++) { const n = int(2, 7), b = Array.from({length: n - 1}, () => int(-4, 4)); b.push(-b.reduce((x, y) => x + y, 0)); const {payments} = C.settle(b), open = b.filter(Boolean); if (!settled(b, payments) || payments.length !== (open.length ? open.length - most(open) : 0)) { bad++; if (bad < 4) console.log(b, payments); } }
  check(!bad, '3,000 random balances settled in the fewest payments', `${bad} bad`);
  eq(C.settle([0, 0]).payments, [], 'nothing owed'); eq(C.settle([-5, -5, 3, 7, 5, -5]).payments.length, 4, 'a pair is found inside a group');
  for (const n of [16, 17, 60]) { const b = Array.from({length: n - 1}, () => int(-1e13, 1e13)); b.push(-b.reduce((x, y) => x + y, 0)); const t = performance.now(), r = C.settle(b), ms = performance.now() - t; check(settled(b, r.payments) && r.payments.length < n, `${n} people settled`); check(ms < 250, `${n} people in ${ms.toFixed(0)} ms`); eq(r.fewest, n <= 16, 'claims the fewest only where it searched'); }
}
if (on('paste')) {
  const P = (t, known, dec) => { const r = C.parseList(t, known, dec === 0 ? 'JPY' : 'EUR'); return r.items.map(i => [i.by, C.parseAmount(i.amt, dec ?? 2).c, i.what, i.for]); }, U = t => C.parseList(t).unread.map(u => u.line);
  eq(P('Tom paid 45 for dinner\nLisa 12.50 parking\nMax: 60 taxi for Tom and Max\n- petrol 40€ Lisa'), [['Tom', 4500, 'dinner', null], ['Lisa', 1250, 'parking', null], ['Max', 6000, 'taxi', ['Tom', 'Max']], ['Lisa', 4000, 'petrol', null]], 'sentences');
  eq(P('[21/12/26, 18:03:11] Tom: paid 45 for dinner\n21/12/2026, 19:03 - Max Power: I got the tickets, 90 euro for Tom\n12/21/26, 7:04 PM - Lisa: 1.234,50 € flights'), [['Tom', 4500, 'dinner', null], ['Max Power', 9000, 'got the tickets', ['Tom']], ['Lisa', 123450, 'flights', null]], 'chat exports, their dates are not amounts');
  eq(P('Taxi Ben 20\nDinner Anna 45.90\nPetrol Ben 30\nMuseum Cleo 18\nBeer 12 Anna'), [['Ben', 2000, 'Taxi', null], ['Anna', 4590, 'Dinner', null], ['Ben', 3000, 'Petrol', null], ['Cleo', 1800, 'Museum', null], ['Anna', 1200, 'Beer', null]], 'what first, who later');
  eq(P('Date\tWho\tWhat\tAmount\n2026-12-01\tAnna Maria\tHotel\t€1,240.00\n2026-12-02\tBen\tFood\t63.20\n2026-12-02\tAnna Maria\tBus\t8'), [['Anna Maria', 124000, 'Hotel', null], ['Ben', 6320, 'Food', null], ['Anna Maria', 800, 'Bus', null]], 'cells from a spreadsheet');
  eq(P('I paid 30 for pizza\nDinner 60 (Tom)\npaid by Lisa: 80 hotel\n12/03 Tom 15 taxi', ['Tom']), [['Me', 3000, 'pizza', null], ['Tom', 6000, 'Dinner', null], ['Lisa', 8000, 'hotel', null], ['Tom', 1500, 'taxi', null]], 'I, brackets, paid by, a day in front');
  eq(P('TOM 5 beer\ntom 6 wine', ['Tom']), [['Tom', 500, 'beer', null], ['Tom', 600, 'wine', null]], 'names in any case'); eq(P('王芳 paid 88 for dinner\nЖеня 12 taxi'), [['王芳', 8800, 'dinner', null], ['Женя', 1200, 'taxi', null]], 'other alphabets');
  eq(P('Tom paid 45 for 3 taxis'), [['Tom', 4500, '3 taxis', null]], 'the number after "paid" is the amount'); eq(P('Tom 1200 ramen', [], 0), [['Tom', 1200, 'ramen', null]], 'yen'); eq(P('Tom 20 drinks for everyone'), [['Tom', 2000, 'drinks', null]], 'everyone');
  const K = (t, cur, fixed) => { const r = C.parseList(t, [], cur, fixed); return [r.cur, r.items.length, r.unread.map(u => u.why)]; };
  eq(K('Tom 23€ taxi\nLisa 12.50 food', 'USD'), ['EUR', 2, []], 'the list takes the currency the text names'); eq(K('Tom 5 taxi', 'GBP'), ['GBP', 1, []], 'or keeps its own'); eq(K('Tom $5 taxi', 'CAD'), ['CAD', 1, []], '$ is the list’s dollar');
  eq(K('Tom $5 taxi', 'EUR'), ['USD', 1, []], 'else the US one'); eq(K('Tom ¥1200 ramen\nTom JPY 300 tea', 'EUR'), ['JPY', 2, []], 'yen by its code'); eq(K('Tom 5€ taxi\nLisa £4 tea\nMax 3 € gum', 'USD'), ['EUR', 2, ['in GBP, the list is in EUR']], 'two currencies are never added up'); eq(K('Tom 5€ taxi', 'USD', true), ['USD', 0, ['in EUR, the list is in USD']], 'a list with expenses keeps its currency');
  const odd = 'hello\nTom 3 nights 90 cabin\nTom 4.20 milk 1.10 bread\n45.00'; eq(P(odd), [], 'what is not clear is left out, not guessed'); eq(U(odd).sort(), odd.split('\n').sort(), 'and each such line is listed');
  eq([P(''), P('  \n\t\n')], [[], []], 'empty'); for (const s of ['('.repeat(3000), 'for '.repeat(3000) + '5', 'a'.repeat(1e5) + ' 5', '1 '.repeat(5000), '\t'.repeat(3000), 'Tom paid by for by 5 for']) { const t = performance.now(); P(s); check(performance.now() - t < 300, `junk is quick: ${s.slice(0, 12)}`); }
  const t = performance.now(), big = C.parseList(Array.from({length: 6000}, (_, i) => `${['Tom', 'Lisa', 'Max'][i % 3]} ${i % 90 + 1}.50 thing ${i}`).join('\n')); check(big.items.length === 5000 && big.unread.length === 1, '5,000 lines are read, the cut is reported', big.items.length); check(performance.now() - t < 3000, `5,000 lines in ${(performance.now() - t).toFixed(0)} ms`);
}
if (on('link')) {
  const l = C.clean({name: 'Ski ❄', cur: 'CHF', people: [{id: 1, n: 'Zoë'}, {id: 2, n: '王芳', w: '2'}, {id: 5, n: '<b>x'}], items: [{by: 1, amt: '12,50', what: 'Käse "gut"'}, {by: 2, amt: '9', mode: 'exact', v: {1: '4'}, for: [1, 5]}, {by: 2, amt: '9', rate: '1.1', mode: 'parts', v: {1: '4'}}, {kind: 'back', by: 1, to: 2, amt: '3', what: ''}]});
  const m = C.unpack(C.pack(l)); eq({...m, draft: 0}, {...l, draft: 0}, 'a list survives its link'); eq(C.compute(m), C.compute(l), 'with the same result');
  for (const s of ['', 'null', '{}', '[1]', '[1,"",0,[],[]]', '[2,"","EUR",[[1,"a"]],[]]', '[1,"","EUR",[["__proto__","a"]],[]]', '[1,1,1,1,1]']) eq(C.unpack(s), null, `refused: ${s}`);
  const x = C.unpack('[1,{"a":1},"XXX",[[1,"a"],[1,"again"],[2,{"t":1}],[3,"' + 'n'.repeat(999) + '"]],[[0,77,{"x":1},"w",[1,99],{},{"1":[2]}],null,7,["b",1,"5","",99],["evil",1,"5","ok",0,0,{"__proto__":{"y":1}}]]]');
  eq([x.name, x.cur, x.people.length, x.people[1].n.length, x.items.length, x.items[0].by, x.items[0].amt, x.items[0].for, x.items[2].mode], ['', 'EUR', 2, 40, 3, 0, '', [1], 'equal'], 'hostile fields are dropped'); check(C.compute(x).total === 500, 'and the rest still computes');
}
if (on('page')) {
  const require = createRequire(import.meta.url); let chromium; try { ({chromium} = require('playwright')); } catch { ({chromium} = require('/opt/node22/lib/node_modules/playwright')); }
  const url = 'http://localhost:8099/tools/expense_splitter.html', b = await chromium.launch(), opt = {viewport: {width: 390, height: 760}, locale: 'en-IE', permissions: ['clipboard-read', 'clipboard-write'], reducedMotion: 'reduce'};
  const open = async o => { const c = await b.newContext({...opt, ...o}), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('console', m => m.type() === 'error' && check(false, 'console', m.text())); p.on('pageerror', e => check(false, 'page error', e.message)); p.on('request', r => { const u = new URL(r.url()); if (!/^(data|blob):/.test(u.protocol)) check(u.host === 'localhost:8099' && !u.search, 'request leaves the site', r.url()); }); return p; };
  const p = await open(), txt = s => p.locator(s).innerText(), result = async () => (await p.locator('#slipIn .pay').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').replace(' Mark paid', ''));
  const add = async (who, a, w) => { await p.click(`#whoC >> text="${who}"`); await p.fill('#amt', a); await p.fill('#what', w); await p.keyboard.press('Enter'); };
  await p.goto(url); eq(await result(), ['Cleo pays Anna €76.00', 'Ben pays Anna €37.50'], 'the worked example'); check(/Example/.test(await txt('#slipIn')), 'is labelled');
  check(await p.evaluate(() => document.querySelector('.pays').getBoundingClientRect().bottom < innerHeight), 'and visible without scrolling');
  await p.click('#startF .go'); check(/names first/.test(await txt('#namesM')), 'an empty start says what to type'); await p.fill('#names', 'Tom, Lisa, Max'); await p.keyboard.press('Enter');
  await add('Tom', '90', 'Hotel'); eq(await result(), ['Lisa pays Tom €30.00', 'Max pays Tom €30.00'], 'first expense'); await add('Lisa', '12,5o', 'Taxi'); check(/not an amount/.test(await txt('#msg')) && (await p.inputValue('#what')) === 'Taxi', 'a wrong amount is explained and nothing is lost'); await p.fill('#amt', '12,50'); await p.keyboard.press('Enter');
  const before = await result(), top = () => p.evaluate(() => document.querySelector('#slipIn').getBoundingClientRect().top); const y = await top(); await p.fill('#amt', 'x'); eq(await top(), y, 'an error moves nothing'); await p.fill('#amt', '');
  await p.click('#ledL button >> nth=0'); await p.click('#amt'); await p.keyboard.type('120'); eq(await p.inputValue('#amt'), '120', 'typing replaces the old figure'); check((await result())[0] !== before[0], 'editing is live'); await p.click('#splitB'); await p.click('#modes >> text=Amounts'); for (const i of [1, 2, 3]) await p.fill(`[data-v="${i}"]`, '10'); check(/Not final: 1 of 2/.test(await txt('#slipIn')), 'an unfinished entry is left out and named'); await p.fill('[data-v="3"]', ''); await p.click('#go'); eq((await result()).length, 2, 'and counts again once it adds up');
  const full = await result(); await p.click('#otherB'); check(await p.locator('#toF').isVisible(), 'another payment opens the payback form'); await p.click('#backB'); await p.click('#slipIn >> text=Mark paid >> nth=0'); eq((await result()).length, 1, 'a payment marked as paid is gone'); await p.click('#toastB'); eq(await result(), full, 'undo brings it back');
  await p.click('#pplB'); await p.fill('#pplN', 'Zoë'); await p.keyboard.press('Enter'); check(/2 earlier expenses/.test(await txt('#pplQ')), 'a late joiner: the page asks about earlier expenses'); eq(await result(), full, 'and leaves them alone unless told'); await p.click('#lateYes'); check((await result()).length > full.length, 'yes shares them'); await p.click('#lateNo'); eq(await result(), full, 'no takes it back'); await p.click('#pplD');
  await p.click('#pasteB'); await p.fill('#pasteT', 'Zoë 12 snacks\nnothing here'); await p.waitForSelector('#pasteGo:not([disabled])'); check(/Left out/.test(await txt('#pasteL')), 'the paste shows what it left out');
  await p.fill('#pasteT', 'Kim 0.03 gum for Kim'); await p.waitForSelector('#lateF:not([hidden])', {timeout: 3000}).catch(() => {}); await p.fill('#pasteT', 'Zoë 12 snacks\nKim 9 gum for Kim'); await p.waitForTimeout(200); await p.click('#pasteGo'); const share = async () => (await p.locator('#tab tbody tr').last().innerText()).split(/\s+/).slice(0, 3); eq(await share(), ['Kim', '9.00', '11.40'], 'someone new in a paste shares that paste (12 / 5 + 9), not the earlier expenses'); const last = await result();
  await p.fill('#lname', 'Trip <b>'); await p.fill('#amt', '7.7'); await p.waitForTimeout(400); await p.reload(); eq([await result(), await p.inputValue('#amt'), await p.inputValue('#lname')], [last, '7.7', 'Trip <b>'], 'a reload keeps the list and the half-typed entry');
  await p.click('#linkB'); await p.waitForTimeout(200); const link = await p.evaluate(() => navigator.clipboard.readText()); const q = await open(); await q.goto(link); await q.waitForSelector('#work:not([hidden])'); eq((await q.locator('#slipIn .pay').allInnerTexts()).length, last.length, 'the link opens the same list elsewhere'); check(!q.url().includes('#'), 'and leaves the address bar');
  const z = await open(); await z.goto(link.slice(0, -12)); await z.waitForSelector('#note:not([hidden])'); check(/incomplete/.test(await z.locator('#noteT').innerText()), 'a cut link says so');
  await p.click('#listsB'); await p.click('#newB'); await p.click('#pasteS'); await p.evaluate(() => navigator.clipboard.writeText(Array.from({length: 5000}, (_, i) => `${['Tom', 'Lisa', 'Max'][i % 3]} ${i % 90 + 1}.50 thing ${i}`).join('\n'))); await p.keyboard.press('Control+V'); await p.waitForSelector('#pasteGo:not([disabled])'); await p.click('#pasteGo'); await p.click('#lWho');
  const ms = await p.evaluate(() => { const a = document.getElementById('amt'), t = performance.now(); for (let i = 1; i < 11; i++) { a.value = String(i); a.dispatchEvent(new Event('input')); } return (performance.now() - t) / 10; }); check(ms < 60, `typing beside 5,000 expenses: ${ms.toFixed(0)} ms a key`);
  await b.close();
}
console.log(`\n${passes} passed, ${failures} failed`); process.exit(failures ? 1 : 0);
