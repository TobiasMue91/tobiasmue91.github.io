import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const html=readFileSync(new URL('../games/dead_letter.html',import.meta.url),'utf8')
const {wires,puzzle,wrong,assign}=Function(html.split('// Rules')[1].split('// View')[0]+';return {wires,puzzle,wrong,assign}')()
for(const i of wires.keys()){
 const p=puzzle(i)
 assert.deepEqual(p,puzzle(i))
 assert.equal(new Set(Object.values(p.cipher)).size,26)
 let map={}
 for(const a of p.letters){
   assert.notEqual(p.cipher[a],a)
   map=assign(map,a,a)
 }
 assert.deepEqual(wrong(p,map),[])
 const [a,b]=p.letters
 assert.deepEqual(wrong(p,assign(map,a,b)),[a,b])
 assert.deepEqual(wrong(p,assign(map,b,'')),[b])
 assert.equal(map[b],b)
}
console.log(wires.length+' wires passed')
