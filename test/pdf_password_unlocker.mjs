// npm run test:pdf_password_unlocker. Optional --engine exercises the real worker
// with @jspawn/qpdf-wasm@0.0.2 and the embedded AES-256 PyMuPDF fixture.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const html = readFileSync(new URL('../tools/pdf_password_unlocker.html',import.meta.url),'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const {accepts,filename,size,duration,rasterSize,pageCount,verify,qualities} =
    vm.runInNewContext(core+';({accepts,filename,size,duration,rasterSize,pageCount,verify,qualities})');

assert(!accepts({name:'photo.png',type:'image/png'}));
assert(accepts({name:'statement',type:'application/pdf'}));
assert(accepts({name:'résumé.PDF',type:''}));
for (const [name,result] of [
    ['Résumé 1.PDF','Résumé 1_unlocked.pdf'], ['a.pdf.pdf','a.pdf_unlocked.pdf'],
    ['statement','statement_unlocked.pdf'], ['.pdf','_unlocked.pdf'],
    ['a'.repeat(5000)+'.pdf','a'.repeat(5000)+'_unlocked.pdf']
]) assert.equal(filename(name),result);
for (const [n,result] of [[0,'0 B'],[1023,'1023 B'],[1024,'1.0 KB'],[1048576,'1.0 MB']])
    assert.equal(size(n),result);
for (const [n,result] of [[999,'<1s'],[1500,'2s'],[59500,'1m 0s']])
    assert.equal(duration(n),result);
for (const value of ['',' ','1,2','1.2','3 pages','0','-1','一','9'.repeat(400)])
    assert.throws(()=>pageCount(value));
assert.equal(pageCount('12'),12);
verify(2,2,2);
assert.throws(()=>verify(2,1,2));
assert.throws(()=>verify(2,2,0));
assert.throws(()=>verify(2,2,3));
for (const [index,w,h,q] of [[1,1200,600,.85],[2,1600,800,.92],[3,2400,1200,.95]]) {
    assert.deepEqual([...rasterSize(800,400,qualities[index][0])],[w,h]);
    assert.equal(qualities[index][1],q);
}
for (const n of [0,-1,NaN,Infinity,16385]) assert.throws(()=>rasterSize(n,1,1));
assert.throws(()=>rasterSize(4096,4097,1));
assert.deepEqual([...rasterSize(4096,4096,1)],[4096,4096]);

if (process.argv.includes('--engine')) {
    const require = createRequire(import.meta.url);
    const path = require.resolve('@jspawn/qpdf-wasm/qpdf.js');
    const worker = html.match(/<script id="worker"[^>]*>([\s\S]*?)<\/script>/)[1];
    const fixture = Buffer.from(html.match(/atob\('([^']+)'\)/)[1],'base64');
    const messages = [];
    const context = vm.createContext({
        require, process, __dirname:path.slice(0,path.lastIndexOf('/')), __filename:path,
        Buffer, TextDecoder, TextEncoder, setTimeout, clearTimeout, console:{},
        importScripts:()=>vm.runInContext(readFileSync(path,'utf8'),context),
        postMessage:data=>messages.push(data)
    });
    vm.runInContext(core+worker.replace("lib+'@jspawn/qpdf-wasm@0.0.2/'",'__dirname+"/"'),context);
    const send = async data => {
        await context.onmessage({data});
        return messages.pop();
    };
    assert.equal((await send({file:new Blob([fixture])})).error,'password');
    assert.equal((await send({password:' coast '})).error,'password');
    const result = await send({password:'coast'});
    assert.equal(result.count,2);
    assert.equal(Buffer.from(result.bytes).subarray(0,5).toString(),'%PDF-');
    assert.equal((await send({file:new Blob([result.bytes])})).plain,2);
    assert.equal((await send({file:new Blob(['broken'])})).error,'invalid');
}
console.log('PDF Password Unlocker checks passed');
