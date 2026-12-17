// npm run test:everywhere — Node only. Exercise the exact inline interpreter,
// campaign and Deep witnesses. No browser, network or saved data required.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../games/everywhere.html',import.meta.url),'utf8')
const source=html.split('<script id="core">')[1].split('</script>')[0]
const {maze,stages,deep,decode,outcome,challenges}=Function(source+';return {maze,stages,deep,decode,outcome,challenges}')()
function verify(level,bank){
  const [name,n,max,conditions,actions,code]=level
  const book=decode(code)
  assert.equal(bank.length,n)
  assert.ok(book.length<=max)
  for(const [c,a] of book)assert.ok(conditions.includes(c)&&actions.includes(a))
  for(const m of bank)assert.equal(outcome(m,book),'pass',name)
}
for(const [s,l] of stages.entries()){
  const bank=Array.from({length:l[1]},(_,i)=>maze(s,i))
  verify(l,bank)
  console.log(l[0],bank.length,'passed, straight-only failures',bank.filter(m=>outcome(m,[[0,0]])!=='pass').length)
}
const m=maze(1,0), trace=[]
assert.equal(outcome(m,[[0,0]]),'wall')
assert.equal(outcome(m,[[0,1]]),'loop')
assert.equal(outcome(m,[[1,1]]),'loop')
assert.equal(outcome(m,decode('1100'),trace),'pass')
assert.equal(trace[0].fire,false)
assert.equal(trace.at(-1).p,m.goal)
assert.equal(trace.filter(t=>t.fire&&t.i===0).length,1)
assert.deepEqual(maze(7,30),maze(7,30))
const pool=challenges()
assert.equal(pool.length,110)
for(const [i,pair] of pool.entries()){
  const bank=Array.from({length:200},(_,j)=>maze(8,j,i+1))
  const level=deep(i+1,bank,pair)
  assert.equal(level[5],pair[1])
  verify(level,bank)
  verify(deep(i+1,bank),bank)
}
console.log(pool.length,'Deep vocabularies')
