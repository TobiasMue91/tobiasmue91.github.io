// Mastermind (games/mastermind.html): the DOM-free rules in its <script id="core">.
// Promises: key-peg scoring is right for repeats (no colour counted twice), the code pool has the
// right size with and without repeats, the per-guess analysis narrows to exactly the codes that
// fit every answer, and the daily code is the same for everyone on a date. No browser needed.
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../games/mastermind.html',import.meta.url),'utf8');
const src=html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module={};new Function('module',src)(module);const MM=module.exports;
let fail=0;const eq=(a,b,m)=>{if(JSON.stringify(a)!==JSON.stringify(b)){fail++;console.log('FAIL',m,a,'!=',b)}};
eq(MM.score([0,1,2,3],[0,1,2,3]),[4,0],'all exact');
eq(MM.score([0,1,2,3],[3,2,1,0]),[0,4],'all misplaced');
eq(MM.score([0,0,1,1],[0,1,0,1]),[2,2],'repeats both ways');
eq(MM.score([0,1,2,3],[0,0,0,0]),[1,0],'repeat in guess counts once');
eq(MM.score([0,0,0,1],[1,0,2,2]),[1,1],'mixed');
eq(MM.score([5,5,4,4],[4,4,5,5]),[0,4],'swapped pairs');
eq(MM.all(4,6,1).length,1296,'4x6 repeats');eq(MM.all(4,6,0).length,360,'4x6 no repeats');eq(MM.all(5,8,1).length,32768,'5x8');
const code=[2,2,4,1],rows=[[0,0,1,1],[2,3,2,4],[1,2,4,2]].map(g=>({guess:g,fb:MM.score(code,g)}));
const A=MM.analyse(4,6,1,rows);
eq(A[0].before,1296,'start');for(let i=1;i<A.length;i++)eq(A[i].before,A[i-1].after,'chain '+i);
const brute=MM.all(4,6,1).filter(c=>rows.every(r=>JSON.stringify(MM.score(c,r.guess))===JSON.stringify(r.fb))).length;
eq(A[2].after,brute,'pool equals brute force');
eq(MM.analyse(4,6,1,[{guess:code,fb:[4,0]}])[0].after,1,'winning guess leaves one');
const r1=MM.makeCode(4,6,1,MM.rng('mm-daily-2026-12-10')),r2=MM.makeCode(4,6,1,MM.rng('mm-daily-2026-12-10'));eq(r1,r2,'daily deterministic');
const nr=MM.makeCode(4,6,0,MM.rng('x'));eq(new Set(nr).size,4,'no-repeat code distinct');
console.log(fail?`${fail} failed`:'mastermind: all passed');process.exit(fail?1:0);
