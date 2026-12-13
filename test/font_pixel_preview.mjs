// node test/font_pixel_preview.mjs — DOM-free checks of the inline preview helpers.
// Font signatures: OpenType "Font file", W3C WOFF 1.0 §3 and WOFF 2.0 §3.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../tools/font_pixel_preview.html', import.meta.url), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/);
assert.ok(core, 'missing inline core');
const { parseSize, sizes, sampleText, fontFormat } = runInNewContext(
  core[1] + '\n;({ parseSize, sizes, sampleText, fontFormat })'
);

for (const [raw, n] of [[' 06 px ', 6], [11, 11], ['96,0 PX', 96], ['12.00px', 12], [' 14\u00a0px', 14]]) {
  assert.equal(parseSize(raw), n);
}
for (const raw of [null, '', '  ', '0', '-6', '5', '97', '12.', '6,1', '96.00000000000000001',
  '10em', '15px px', '1e1', '１２', '9'.repeat(100000)]) {
  assert.equal(parseSize(raw), null);
}
for (let n = 6; n <= 96; n++) {
  const row = Array.from(sizes(n));
  assert.deepEqual(row, [row[0], row[0] + 1, row[0] + 2]);
  assert.ok(row.includes(n) && row[0] >= 6 && row[2] <= 96);
  if (n > 6 && n < 96) assert.equal(row[1], n);
}

assert.equal(sampleText(' \t\r\n '), '');
assert.equal(sampleText('\n  \r\n  字  fj  \r\nnext'), '字  fj');
assert.equal(sampleText('abc\u2028def'), 'abc');
assert.equal(sampleText('x'.repeat(1000000)), 'x'.repeat(60));
for (const cluster of ['e\u0301', '👩🏾‍💻', '🇩🇪']) {
  assert.equal(sampleText(cluster.repeat(60) + 'x'), cluster.repeat(60));
}

const bytes = s => new TextEncoder().encode(s);
assert.equal(fontFormat(Uint8Array.of(0, 1, 0, 0, 0, 3)), 'TTF');
for (const [magic, kind] of [['true', 'TTF'], ['OTTO', 'OTF'], ['wOFF', 'WOFF'], ['wOF2', 'WOFF2']]) {
  assert.equal(fontFormat(bytes(magic + 'more')), kind);
}
for (const invalid of ['', 'wOF', 'woff', 'ttcf', 'OTTo', '字abc']) {
  assert.equal(fontFormat(bytes(invalid)), null);
}
console.log('Font Pixel Preview checks passed');

// Optional browser checks: node test/font_pixel_preview.mjs browser
if (process.argv.includes('browser')) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(new URL('../tools/font_pixel_preview.html', import.meta.url).href);
      assert.equal(await page.locator('canvas').count(), 6);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.fill('#sample', 'Hôtel 0O · 11');
      await page.fill('#size', ' 12,0 px ');
      assert.equal(await page.locator('.active b').innerText(), '12 px');
      assert.ok(await page.evaluate(() => {
        const [a,b] = document.querySelectorAll('.active canvas');
        const pixels = c => c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const x = pixels(a), y = pixels(b);
        return x.some(v => v < 200) && b.width === a.width*8 && b.height === a.height*8 &&
          y.every((v,i) => v === x[4*(Math.floor(i/(4*b.width*8))*a.width +
            Math.floor((i/4 % b.width)/8)) + i%4]);
      }));
      await page.fill('#size', '-3');
      assert.ok(await page.isDisabled('#save'));
      await page.fill('#size', '6');
      await page.reload();
      assert.equal(await page.inputValue('#size'), '6');
      await page.setInputFiles('#file', { name:'bad.ttf', mimeType:'font/ttf', buffer:Buffer.from('bad') });
      await page.waitForSelector('#notice:text("Could not open")');
      const [dl] = await Promise.all([page.waitForEvent('download'),page.click('#save')]);
      assert.equal(dl.suggestedFilename(), 'font-pixels.png');
      assert.equal(await dl.failure(), null);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
}
