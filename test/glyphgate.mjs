// npm run test:glyphgate — pure Node. Exercise semantics, shortest witnesses,
// seeded generation and the actual auto-player behind par for all 13 gates.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../games/glyphgate.html', import.meta.url), 'utf8');
const source = html.split('<script id="rules">')[1].split('</script>')[0];
const { rowAt, atom, accepts, witness, generate, candidates } =
    Function(source+';return {rowAt,atom,accepts,witness,generate,candidates}')();

const rows = Array.from({length:66429}, (_,i)=>rowAt(i));
assert.equal(new Set(rows).size,66429);
assert.equal(rows.at(-1),'88888');
assert.ok(rows.every((r,i)=>/^[0-8]{1,5}$/.test(r)&&(!i||r.length>=rows[i-1].length)));
const red = {left:[0,0,1,0]};
const noRed = {left:[0,1,0,0]};
assert.equal(witness(red,{...noRed,neg:true}),null);
assert.equal(witness({left:[1,0,5]}, {left:[1,1,5]}),null);
assert.equal(witness({left:[1,0,5]}, {left:[1,0,4]}),'0000');
assert.equal(witness({left:[0,1,5,14]}, {left:[0,0,6,0]}),'88888');
assert.equal(atom('046',[4,0,2]),false);
assert.equal(atom('046',[5,0,2]),true);
assert.equal(atom('046',[3,2,3]),false);
assert.equal(atom('006',[3,3,3]),true);
assert.equal(atom('001',[6,0,1]),true);
assert.equal(atom('036',[7,0,2]),true);
assert.equal(atom('012',[8,0,1]),true);
assert.equal(atom('028',[9,10]),false);
assert.equal(atom('028',[9,11]),false);
assert.equal(atom('063',[9,11]),true);
for(const row of ['0','3','1','4']) {
    const a=+row<3,b=+row%3===0;
    for(const [join,expected] of [a&&b,a||b,!a||b,a!==b].entries())
        assert.equal(accepts(row,{...red,right:[2,0,3],join}),expected);
}
for(let level=0;level<13;level++){
    const {law,givens}=generate(level,123);
    assert.deepEqual(generate(level,123),{law,givens});
    assert.ok(accepts(givens[0],law)&&!accepts(givens[1],law));
    const {pool,split,narrow,unpack}=candidates(level,givens);
    let set=pool,probe;
    while((probe=split(set))!==null){
        const smaller=narrow(set,probe,accepts(probe,law));
        assert.ok(smaller.length>0&&smaller.length<set.length);
        set=smaller;
    }
    assert.ok(set.length);
    assert.equal(witness(law,unpack(set[0])),null);
}
console.log('Glyphgate passed across all 13 gates.');
