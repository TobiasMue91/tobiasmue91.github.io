/*
 * Sensitive Data Redactor: what it finds, what it leaves alone, and that nothing found stays readable.
 *
 *   npm run test:redactor
 *
 * Runs the DOM-free <script id="core"> block of tools/sensitive_data_redactor.html in Node, then, where
 * Chromium and a server on port 8099 are at hand, the page: copying right after typing and searching a PDF.
 * A line in HIDE is [text, ...what must be gone]; a line in LEAVE must come back unchanged. The page's own samples
 * are run too: before this suite existed, its "Leaky JSON" sample kept its password.
 * Every credential, card and IBAN here is a published example or made up.
 */
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const page = readFileSync(new URL('../tools/sensitive_data_redactor.html', import.meta.url), 'utf8');
const core = /<script id="core">([\s\S]*?)<\/script>/.exec(page)[1];
const ctx = vm.createContext({});
vm.runInContext(core.replace('const Redactor =', 'var Redactor ='), ctx);
const R = ctx.Redactor;
const ON = {email: 1, phone: 1, payment: 1, identity: 1, secret: 1, network: 1, location: 1}; // dates are off by default

let ran = 0, failed = 0;
const ok = (good, what) => {
    ran++;
    if (!good) { failed++; console.log('  FAIL ' + what); }
};
const clean = (text, opts = {}, mode = 'label') => R.redact(text, R.numberFindings(R.detect(text, {enabled: ON, ...opts})), mode);

const HIDE = [
    // phones: how people write them, and in columns
    ['555-123-4567\n555-987-6543\n555-222-1111', '4567', '6543', '1111'],
    ['+49 170 1234567\n0170/1234567\n(555) 123-4567\n555.123.4567', '1234567', '123-', '4567', '555'],
    ['Call 555-1234 or +33 1 23 45 67 89', '1234', '23 45'],
    ['Tel.: 9123 4567', '9123'], ['Handy 0049 (0)151 23456789', '0151', '23456789'],
    ['0170 1234567 0171 7654321', '1234567', '7654321'],
    // mail
    ['Anna.Müller@firma-x.de', 'Anna', 'Müller', 'firma'], ["<o'brien+x@mail.co.uk>", 'brien', 'mail.co'], ['jürgen@straße.de', 'rgen', 'stra'],
    // money
    ['DE89 3704 0044 0532 0130 00 BIC: COBADEFFXXX', '3704', '0130', 'COBA'], ['gb82west12345698765432', 'west'],
    ['4111 1111 1111 1111', '4111'], ['378282246310005', '3782'], ['4111-1111-1111-1112', '1112'], ['card ending in 4242', '4242'],
    ['Konto: 1234567, BLZ 37040044', '1234567'],
    // secrets
    ['{"password": "hunter2 and more", "pin": 1234}', 'hunter2', 'more', '1234'], ["{'apiKey': 'abc', x: 1}", "'abc'"], ['{"password":"a\\"b c"}', 'b c'],
    ['DB_PASSWORD=hunter2', 'hunter2'], ['dbPassword: hunter2', 'hunter2'], ['Password:\nhunter2', 'hunter2'], ['Wi-Fi password: correct horse battery', 'correct', 'horse', 'battery'],
    ['Your password is Tr0ub4dor&3.', 'Tr0ub'], ['Authorization: Bearer abc123def456', 'abc123'], ['Authorization: Basic dXNlcjpwYXNz', 'dXNl'],
    ['curl -H "Authorization: Bearer abc.def-123"', 'abc.def'], ['postgres://admin:s3cret@db.host/x', 'admin', 's3cret'], ['https://x.com/cb?code=abc&access_token=zzz9', 'abc', 'zzz9'],
    ['Cookie: sid=abc; theme=dark', 'abc'], ['<user><password>abc def</password></user>', 'abc', 'def'], ['sk_live_51NXQ2zA9fD4kLmP', '51NX'],
    ['sk-ant-api03-abcdefghijkl_mn', 'api03'], ['github_pat_11ABCDEFG0123456789abcd', '11ABC'], ['xoxb-123456789012-abcdef', 'abcdef'], ['AKIAIOSFODNN7EXAMPLE', 'IOSF'],
    ['-----BEGIN RSA PRIVATE KEY-----\nMIIEabc\n-----END RSA PRIVATE KEY-----', 'MIIE'], ['the key zq81-kk is old\ntoken: zq81-kk', 'zq81'],
    // people
    ['Name: Maya Chen\nMaya called; Chen was out.', 'Maya', 'Chen'], ['Elena García wrote from elena.garcia@studio.example', 'Elena', 'García'],
    ['Dear Mr. O’Brien,\nthank you\nBest regards,\nPeter van Dam', 'Brien', 'Peter', 'Dam'], ['Herr Müller und Frau Dr. Weiß', 'Müller', 'Weiß'],
    ['born 14 August 1992', '1992', 'August'], ['DOB: 08/14/1992', '1992'], ['geboren am 03.04.1981', '1981'], ['SSN 123-45-6789', '6789'], ['NI number AB123456C', '123456'], ['Passport: C01X00T47', 'X00'],
    ["Je soussignée Élodie Lefèvre-Martin, née le 14 juillet 1983 à Nantes", 'lodie', 'Martin', '1983'],
    ['Hola, soy Javier Ortega y vivo en la calle Mayor 14, 3º B, 28013 Madrid. Mi DNI es 12345678Z.', 'Javier', 'Ortega', 'Mayor', '28013', '12345678'],
    ['the contract with Tom Berger (tom.b@kiesel.de) is ready. The login is tberger.', 'Tom', 'Berger', 'tberger'], ['her son Tom and seine Tochter Lena', 'Tom', 'Lena'],
    ['Patient: Margaret Hill, 72F, BP 120/80. NHS number 943 476 5919', 'Margaret', 'Hill', '5919'], ['"codiceFiscale":"RSSMRC85T10F205Z"', 'RSSM'], ['mail a.kowalczyk [at] firma.pl', 'kowal', 'firma'],
    ['{"session":"9f8e7d6c5b4a3921","user_id":88213}', '9f8e', '88213'], ['the door code is 4471#, ask @ben_harlow92', '4471', 'harlow'],
    // tables
    ['name,email,plan\nmark stone,ms@x.io,pro\n"Lee, Ann",al@x.io,free', 'mark', 'stone', 'Lee', 'Ann'],
    ['Vorname;Nachname;Telefon\njan;meier;12345', 'jan', 'meier', '12345'], ['id\tpassword\n1\tabc def\n2\tqq', 'abc', 'def', 'qq'],
    // places and networks
    ['Am Alten Markt 7b, 83646 Bad Tölz', 'Markt', '83646', 'Tölz'], ['ul. Długa 12/4, 00-238 Warszawa', 'uga', '00-238', 'Warsz'], ['ул. Ленина, д. 5, кв. 12', 'Ленина', '12'],
    ['東京都渋谷区神南1-2-3、電話は03-1234-5678です', '渋谷', '1234'],
    ['12 Calle de Atocha, Madrid 28012', 'Atocha', 'Madrid', '28012'], ['Ship to 88 Clement Street, Apt 4, San Francisco, CA 94118', 'Clement', 'Apt', 'Francisco', '94118'],
    ['Musterstraße 12a, 10115 Berlin', 'Muster', '12a', 'Berlin'], ['12 rue de la Paix, 75002 Paris', 'Paix', 'Paris'], ['10 Downing Street, London SW1A 2AA', 'Downing', 'SW1A'],
    ['at 52.52001, 13.40495', '52.52', '13.40'], ['192.168.1.1 2001:db8::1 fe80::1ff:fe23:4567:890a ::1', '192', 'db8', 'fe80', '::1'], ['00-1A-2B-3C-4D-5E', '1A'],
];
// A label covers its value, not the sentence after it
const EXACT = [
    ['Tom (07700 900123) and', 'Tom (⟦PHONE NUMBER⟧) and'], ['NHS number 943 476 5919', 'NHS number ⟦ID NUMBER⟧'],
    ['Phone: +49 170 1234567 and mail a@b.de please', 'Phone: ⟦PHONE NUMBER⟧ and mail ⟦EMAIL ADDRESS⟧ please'],
    ['Passport: C01X00T47 was lost', 'Passport: ⟦ID NUMBER⟧ was lost'], ['DOB: 08/14/1992 in Bonn', 'DOB: ⟦DATE OF BIRTH⟧ in Bonn'],
];
const LEAVE = [
    'Ticket number 20481', 'port 52144 open, build 20261220081501', 'BP 120/80', '{"version":"1.2.3.4"} and v4.12.0.1', 'ISBN 978-3-16-148410-0', 'Password: must be 12 characters', 'Address: see website',
    'The login is broken', '@media print and @font-face',
    '[2026-07-26 09:14:03] worker started in 1200 ms', 'Order 2026-07-19 08:15:00 total 1,234.50 USD, v1.2.3', 'id 550e8400-e29b-41d4-a716-446655440000',
    'pi is 3.1415926535 and std::vector at 12:34:56', 'product,price\nBlue Chair,20\nRed Table,30', 'The password is required. Choose a password that is long.',
    '{"max_tokens": 4096, "token_count": 12, "password": null, "secretary": "yes"}', '5 minutes on the way to the Main Street office', 'Reference: INV-2026-0719', 'Hi team, thanks. Best regards',
    'const token = null; if (a::b) return', '', '   \n\n',
];
for (const [text, ...gone] of HIDE) {
    const out = clean(text).replace(/⟦[^⟧]*⟧/g, '█');
    ok(gone.every(g => !out.includes(g)), JSON.stringify(text) + ' -> ' + JSON.stringify(out));
}
for (const [text, want] of EXACT) ok(clean(text) === want, JSON.stringify(text) + ' -> ' + JSON.stringify(clean(text)));
for (const text of LEAVE) ok(clean(text) === text, 'left alone: ' + JSON.stringify(text) + ' -> ' + JSON.stringify(clean(text)));

// The page's own samples
const samples = vm.runInNewContext('(' + /const samples = (\{[\s\S]*?\n {8}\});?/.exec(page)[1] + ')');
const all = Object.values(samples).map(s => clean(s)).join('\n');
for (const leak of ['Maya', 'Chen', '0137', '94118', '4242', 'sk_live', '1992', 'Jonas', 'correct-horse', 'sk-proj', '203.0', 'eyJ', 'lucas', 'Lucas', 'ghp_', '901820', 'Elena', 'García', '3704', '4111', 'Atocha'])
    ok(!all.includes(leak), 'sample still shows ' + leak);
ok(clean(samples.clean) === samples.clean, 'the clean sample stays as it is');

// Switches, own words, leaving things visible
ok(clean('a@b.de 2020-01-02', {enabled: {...ON, email: 0, date: 1}}).startsWith('a@b.de ⟦DATE'), 'switches are respected');
ok(clean('Project Falcon, falcon and Falconry', {terms: ['falcon']}) === 'Project ⟦HIDDEN BY YOU⟧, ⟦HIDDEN BY YOU⟧ and Falconry', 'own words, whole and in any case');
ok(clean('xFALCONx', {terms: ['falcon']}) === 'x⟦HIDDEN BY YOU⟧x', 'a word that only stands inside others is hidden there');
ok(clean('a+b (x) [y] $1', {terms: ['(x) [y]', '$1']}) === 'a+b ⟦HIDDEN BY YOU⟧ ⟦HIDDEN BY YOU⟧', 'own words are not patterns');
ok(clean('Name: Ann Lee\nAnn wrote', {keep: ['Ann Lee']}) === 'Name: Ann Lee\nAnn wrote', 'a name left visible stays so, its parts too');
ok(clean('Elena García, elena.garcia@x.de', {keep: ['Elena García']}) === 'Elena García, ⟦EMAIL ADDRESS⟧', 'also one that was found word by word');
ok(clean('order 123456789', {keep: ['123456789']}) === 'order 123456789', 'left visible on request');

// What stands in for the data gives nothing away
ok(clean('a@b.de c@d.de A@b.de', {}, 'hash') === '⟦EMAIL_1⟧ ⟦EMAIL_2⟧ ⟦EMAIL_1⟧', 'same value, same number');
ok(clean('pin: 1234', {}, 'block').length === clean('pin: 123456789012', {}, 'block').length, 'blocks do not show the length');
ok(clean('x a@b.de', {}, 'vanish') === 'x ', 'vanish');
for (const mode of ['block', 'label', 'hash', 'synthetic', 'vanish']) ok(!/maya|chen|0137|sk_live/i.test(clean(samples.support, {}, mode)), mode + ' hides the sample');

// Findings are in order, do not overlap, and carry the text they cover
const mix = Object.values(samples).join('\n');
const f = R.detect(mix, {enabled: ON});
ok(f.every((x, i) => x.value === mix.slice(x.start, x.end) && (!i || x.start >= f[i - 1].end)), 'findings in order, apart, and true to the text');

// Long input must not hang the tab
const long = {mix: (mix + '\n').repeat(700), names: 'first name,last name\n' + 'Ab,Cd\n'.repeat(40000), a: 'a'.repeat(3e5), ids: 'iban: ' + 'A1 '.repeat(5e4) + '!', caps: 'iban: ' + 'A'.repeat(2e5) + '!', digits: '1 '.repeat(1e5), capitals: 'Abc-Def'.repeat(4e4), colons: 'a:'.repeat(1e5),
    tags: '<a '.repeat(1e5), at: 'a.b@'.repeat(5e4), quotes: "a='".repeat(4e4), streets: '1 Abc Def Ghi '.repeat(2e4), slashes: '://a'.repeat(5e4), spaces: ' '.repeat(2e5), lines: '\n'.repeat(2e5)};
for (const [name, text] of Object.entries(long)) {
    ctx.text = text;
    try { vm.runInContext('Redactor.detect(text)', ctx, {timeout: 6000}); ok(true); } catch (e) { ok(false, 'too slow on ' + name + ': ' + e.message); }
}

// The page itself: copying straight after typing, and a PDF whose own text is found on every page. Needs Chromium,
// `npx http-server -p 8099` and the CDN the page loads its PDF libraries from; skipped without them.
async function inBrowser() {
    let chromium, browser;
    try {
        ({chromium} = createRequire(import.meta.url)('playwright'));
        if (!(await fetch('http://localhost:8099/tools/sensitive_data_redactor.html')).ok) throw 0;
        browser = await chromium.launch();
    } catch { return console.log('page part skipped: no Chromium or no server on port 8099'); }
    try {
        const p = await browser.newPage({viewport: {width: 390, height: 844}});
        const errors = [];
        p.on('pageerror', e => errors.push(String(e)));
        await p.goto('http://localhost:8099/tools/sensitive_data_redactor.html');
        await p.evaluate(() => { navigator.clipboard.writeText = async t => { window.copied = t; }; });
        await p.evaluate(() => { // no pause between the paste and the copy
            const t = document.querySelector('#input');
            t.value = 'mail anna@x.de';
            t.dispatchEvent(new Event('input'));
            document.querySelector('#copyBtn').click();
        });
        ok(await p.evaluate(() => window.copied) === 'mail ████████', 'copy right after typing is redacted');
        ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll on a phone');
        if (!await p.evaluate(() => Boolean(window.pdfjsLib && window.jspdf))) return console.log('PDF part skipped: its libraries did not load');
        const pdf = await p.evaluate(() => {
            const d = new jspdf.jsPDF();
            d.text('Phone: +49 170 1234567 and mail a.b@example.org end', 15, 20);
            d.text('Name: Nora Feldmann', 15, 40);
            d.text('555-123-4567', 15, 80);
            d.text('555-987-6543', 15, 87);
            d.text('+49 170 7654321', 100, 150, {angle: 90});
            d.addPage();
            d.text('IBAN DE89 3704 0044 0532 0130 00', 20, 20);
            d.text('Nora signs here.', 20, 40);
            return d.output('datauristring').split(',')[1];
        });
        await p.setInputFiles('#fileInput', {name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf, 'base64')});
        await p.waitForFunction(() => document.querySelector('#docPageCount').textContent === '2' && document.querySelector('#docStatus').textContent === 'Ready');
        ok(await p.isVisible('#docUnseen'), 'says that the pages have not been searched');
        await p.click('#docScanBtn');
        await p.waitForFunction(() => document.querySelector('#docStatus').textContent === 'Ready', null, {timeout: 30000});
        ok(await p.innerText('#docBoxCount') === '8', 'eight redactions over both pages, sideways text and a name met again on page 2 included: ' + await p.innerText('#docBoxCount'));
        ok(!await p.isVisible('#docUnseen'), 'every page searched');
        ok(!errors.length, 'no page errors: ' + errors);
    } finally { await browser.close(); }
}
await inBrowser();

console.log(failed ? `${failed} of ${ran} checks failed` : `${ran} checks passed`);
process.exit(failed ? 1 : 0);
