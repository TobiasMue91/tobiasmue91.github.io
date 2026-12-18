// npm run test:lorem_ipsum — Node only. Check both exports against the
// same visible text, legacy layout bounds and literal user keywords.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page = readFileSync(new URL('../tools/lorem_ipsum.html', import.meta.url), 'utf8');
const core = page.split('<script id="core">')[1].split('</script>')[0];
const generate = Function(core + '\nreturn generate')();
const date = new Date(2024, 1, 29);
const run = opts => generate({kind:'article', style:'lorem', seed:1, raw:3, keys:'', ...opts}, date);
for (const raw of ['', ' ', '-1', '0', '1,5', 'Infinity', '2x', '9'.repeat(100000)]) {
  assert.equal(run({raw}).field, 'amount');
}
for (const raw of [' 3 ', '3,0', '03.00']) assert.deepEqual(run({raw}),run({}));
assert.match(run({}).plain, /^Lorem ipsum dolor sit amet\n\nPublished February 29, 2024\n\nLorem ipsum/);
assert.deepEqual(run({keys:'  , , '}),run({}));
assert.equal(run({keys:'a'.repeat(161)}).field,'keys');
assert.equal(run({keys:','.repeat(1000000)}).field,'keys');
assert.equal(run({keys:'a'.repeat(160)}).used,1);
assert.notEqual(run({seed:77}).plain,run({}).plain);
const cases = [
  ['article',1,6,/<h2/g], ['cards',2,12,/class="card"/g],
  ['list',3,24,/<li>/g], ['form',0,0,/class="form-field"/g]
];
for (const [kind,min,max,pattern] of cases) {
  if (max) for (const raw of [min-1,max+1]) assert.equal(run({kind,raw}).field,'amount');
  for (const style of ['lorem','tech','food','marketing']) {
    for (let raw=min; raw<=max; raw++) {
      const {html, plain, count} = run({kind,raw,style,keys:' <b>日本語</b> & café 🍲 ',seed:raw+89});
      assert.equal(html.match(pattern).length,max ? raw : 4);
      assert.ok(html.includes('&lt;b&gt;日本語&lt;/b&gt; &amp; café 🍲'));
      assert.ok(!html.includes('<b>'));
      const visible = html.replace(/<[^>]+>/g,' ').replaceAll('&lt;','<')
        .replaceAll('&gt;','>').replaceAll('&amp;','&').trim().split(/\s+/);
      assert.deepEqual(visible,plain.split(/\s+/));
      assert.equal(count,visible.length);
      if (kind === 'article') assert.equal(html.match(/class="article-tag"/g).length,4);
    }
  }
}
console.log('StructuredIpsum: 160 layout/style combinations and input boundaries passed');
const list = run({kind:'list', raw:3, keys:' apple pie , , pear ',style:'food'});
assert.equal(list.items.split('\n').length,3);
assert.ok(list.items.includes('apple pie') && list.items.includes('pear'));
