// npm run test:word_counter — Node 20+, no browser or server.
// Whitespace tokens, JS string lengths, X weighted ranges and GSM 03.38 units.
// Title and sentence case in every alphabet, not only a to z.
// See docs.x.com/fundamentals/counting-characters and twilio.com/docs/glossary/what-sms-character-limit.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../tools/word_counter.html',import.meta.url),'utf8');
const core=html.split('<script id="core">')[1].split('</script>')[0];
const {excessStart,parseLimit,count,post,sms,transforms,analyze,diff,searchFor,duration}=Function(core+';return {excessStart,parseLimit,count,post,sms,transforms,analyze,diff,searchFor,duration}')();
const cases=[
  ['',0,0,0,1,0,'0s','0s',0,0,160,0],
  ['  \t\n\n ',0,6,0,3,0,'0s','0s',6,6,70,1],
  ['Hello hello HELLO!',3,18,16,1,2,'1s','2s',18,18,160,1],
  ["don't re-enter １２３…",3,19,17,1,3,'1s','2s',23,19,70,1],
  ['a\u00a0b\tc\nD\n',4,8,4,3,4,'2s','2s',8,8,70,1],
  ['e\u0301 é 👩‍💻 🇩🇪',4,15,12,1,4,'2s','2s',9,15,70,1],
  ['Go https://foo.com/a). 猫!',3,25,23,1,3,'1s','2s',32,25,70,1],
  ['^{}[]~|€',1,8,8,1,1,'1s','1s',9,16,160,1],
  ['a'.repeat(160)+'^',1,161,161,1,1,'1s','1s',161,162,160,2],
  ['b'.repeat(69)+'🙂',1,71,71,1,1,'1s','1s',71,71,70,2]
];
for(const [text,...expected] of cases){
  const {total,limit,parts}=sms(text);
  assert.deepEqual([...Object.values(count(text)),post(text).total,total,limit,parts],expected,text);
}
assert.equal(count('a\r\nb\rc').lines,3);
assert.equal(count('a '.repeat(500000)).words,500000);
assert.equal(duration(200,200),'1m');
assert.equal(duration(131,130),'1m 1s');
assert.equal(sms('a'.repeat(160)).parts,1);
assert.equal(sms('€'.repeat(153)).parts,3);
assert.equal(sms('🙂'.repeat(67)).parts,3);
assert.equal(sms('🙂'.repeat(35)).parts,1);
assert.equal(post('https://x.com').total,23);
assert.equal(post('👨‍👩‍👧‍👦').total,2);
assert.equal(transforms.upper('weiß'),'WEISS');
assert.equal(transforms.lower('É'),'é');
assert.equal(transforms.title('the SKY'),'The Sky');
assert.equal(transforms.sentence(' i AM! ARE you?'),' I am! Are you?');
for(const [text,title,sentence] of [
  ['ÉRIC naïve ÜBER straße','Éric Naïve Über Straße','Éric naïve über straße'],
  ['über uns. élan? ça va','Über Uns. Élan? Ça Va','Über uns. Élan? Ça va'],
  ['привет мир. как дела','Привет Мир. Как Дела','Привет мир. Как дела'],
  ['καλημέρα κόσμε','Καλημέρα Κόσμε','Καλημέρα κόσμε'],
  ["don’t (e\u0301cole) well-known","Don’t (E\u0301cole) Well-known","Don’t (e\u0301cole) well-known"],
  ['“wait,” said léa. “why?” «non.» ¿qué?','“Wait,” Said Léa. “Why?” «Non.» ¿Qué?','“Wait,” said léa. “Why?” «Non.» ¿Qué?'],
  ['at 3.5 km. 3 cats','At 3.5 Km. 3 Cats','At 3.5 km. 3 cats'],
  ['გამარჯობა 👩‍💻 猫','გამარჯობა 👩‍💻 猫','გამარჯობა 👩‍💻 猫']
]){
  assert.equal(transforms.title(text),title);
  assert.equal(transforms.sentence(text),sentence);
}
assert.equal(transforms.spaces('  a \n b   c '),'a\nb c');
assert.equal(transforms.breaks('a\n\n b'),'a b');
assert.equal('a.b A.B'.replace(searchFor('a.b'),'[$&]'),'[a.b] [A.B]');
assert.equal(analyze({text:'a a a',query:'a',selection:'a'}).matches,3);
assert.equal(analyze({text:'猫',target:'twitter',selection:'猫'}).selected.weighted.total,2);
assert.deepEqual(diff('one three','one two three'),[['span','one'],['ins','two'],['span','three']]);
assert.equal(diff('a '.repeat(5001),'').at(-1)[0],'strong');
for(const invalid of ["","   ","-2","0","2,3","oops","1e4","9".repeat(300)]) assert.equal(parseLimit(invalid),0);
assert.equal(parseLimit(" 25,0 "),25);
assert.equal(parseLimit("30.0"),30);
assert.deepEqual(diff("end","one two end"),[["ins","one two"],["span","end"]]);
assert.equal(excessStart('  hello\tworld!\n  3',2,'words'),17);
assert.equal(excessStart('one two ',2,'words'),-1);
assert.equal(excessStart('🙂',2,'chars'),-1);
assert.equal(excessStart('a🙂b',2,'chars'),1);
assert.equal(excessStart('abc👩‍💻!',6,'chars'),3);
assert.equal(excessStart('e\u0301!',1,'chars'),0);
assert.equal(excessStart('A🙂',1,'chars'),1);
assert.equal(analyze({text:'a b c',unit:'words',limit:2}).excess,4);
assert.equal(analyze({text:'a b c',unit:'chars',limit:2,target:'sms'}).excess,-1);
console.log('10 contract vectors, boundaries and excess selections passed');
