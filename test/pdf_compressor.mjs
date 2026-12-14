// Run npm run test:pdf_compressor. No browser or dependencies.
// ISO 32000-1 §8.3.2.3: default units are 1/72 in. A 8.5 × 11 in sheet
// therefore has 612 × 792 units, independently of JPEG sampling density.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../tools/pdf_compressor.html',import.meta.url),'utf8');
const core=html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const {estimate,options,bytes,filename,largeFile,difference,dimensions,presets}=vm.runInNewContext(
    core+';({estimate,options,bytes,filename,largeFile,difference,dimensions,presets})');
for (const [k,pair,w,h] of [
    ['Light',[35,.75],459,594],['Balanced',[55,1],612,792],['Quality',[80,1.5],918,1188]
]) {
    assert.deepEqual([...presets[k]],pair);
    assert.deepEqual([...dimensions(612,792,pair[1])],[w,h]);
    assert.deepEqual([...dimensions(792,612,pair[1])],[h,w]);
}
for (const n of [0,-5,Infinity,NaN,1e15,8193]) assert.throws(()=>dimensions(n,10,1));
assert.throws(()=>dimensions(4001,4000,1));
assert.deepEqual([...dimensions(4000,4000,1)],[4000,4000]);
for (const value of [undefined,null,{},' ',{quality:50,scale:'1,5'},{quality:0,scale:1},
    {quality:96,scale:1},{quality:15,scale:2.25},{quality:20,scale:-1}])
    assert.deepEqual({...options(value)},{quality:55,scale:1,gray:false});
for (const quality of [10,95]) for (const scale of [.5,2])
    assert.deepEqual({...options({quality,scale,gray:true})},{quality,scale,gray:true});
for (const [n,str] of [[0,'0 B'],[1023,'1023 B'],[1024,'1.0 KB'],[1048575,'1024.0 KB'],
    [1048576,'1.00 MB'],[262144,'256.0 KB'],[104857600,'100.00 MB']]) assert.equal(bytes(n),str);
assert.equal(largeFile(104857600),false);
assert.equal(largeFile(104857601),true);
assert.equal(filename(' résumé.2.PDF'),' résumé.2_compressed.pdf');
assert.equal(filename('scan'),'scan_compressed.pdf');
for (const [n,result] of [[1200,'20% larger'],[1001,'<1% larger'],[1000,'Same size'],
    [999,'<1% smaller'],[1,'>99% smaller'],[250,'75% smaller']])
    assert.equal(difference(1000,n),result);
assert.equal(estimate(8192,3),27136);

// Exercise the actual worker protocol with a stub encoder. Even a forced hash
// collision must preserve different images and independent page dimensions.
const worker=html.match(/<script id="builder" type="text\/plain">([\s\S]*?)<\/script>/)[1];
const pages=[];
let embeds=0;
const doc={
    embedJpg:()=>++embeds,
    addPage:([w,h])=>({drawImage:image=>pages.push([w,h,image])})
};
const self={};
vm.runInNewContext(worker,{
    self,importScripts(){},postMessage(value){assert.equal(value,null)},
    PDFLib:{PDFDocument:{create:()=>doc}},Math:{imul:()=>0}
});
for (const [width,pixels] of [[612,[1,2]],[792,[1,2]],[612,[1,3]],[612,[1]]]) {
    const jpeg=new Blob([Uint8Array.from(pixels)]);
    await self.onmessage({data:{jpeg,width,height:800}});
}
assert.deepEqual(pages,[[612,800,1],[792,800,1],[612,800,2],[612,800,3]]);
console.log('PDF compressor core and image reuse passed');
