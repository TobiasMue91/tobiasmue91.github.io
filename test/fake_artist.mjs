// npm run test:fake_artist — the same DOM-free rules as the host and shared phone.
// Checks the information sent to each seat, turn and ballot validation, both routes
// to a win, word rotation and stroke settings, deterministic deals, room invitations, reconnects and departures. No PeerServer needed.
// npm run test:fake_artist -- --browser adds a Chromium round with touch, keyboard,
// visibility changes, stroke selection, replay and a PNG pixel check. No network needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page = readFileSync(new URL('../games/fake_artist.html', import.meta.url), 'utf8');
const Rules = Function(page.split('<script id="rules">')[1].split('</script>')[0] + '\nreturn Rules;')();
const names = ['Ada','Bo','Cal','Dee','Eli','Fay','Gio','Hal'];
const lines = [[1,2,600,520],[3,4]];
assert.throws(() => Rules.deal(['Ada','ada','Eli'], 1));
assert.throws(() => Rules.deal(['A','B'], 1));
for (const bad of [[],[[]],[[0]],[[-1,0]],[[1,521]],[[601,2]],[[1.5,2]],[[null,1]],[[1,2],[3,4],[5,6]],[Array(1202).fill(0)]])
    assert.equal(Rules.validLines(bad), false);

const config=Rules.defaults;
for (const lang of ['en','de','es','fr']) {
    const categories=Rules.topics(lang);
    assert.equal(categories.length,11);
    for (const i of config.topics) {
        const s=Rules.deal(names,123456,i,'',{...config,lang,topics:[i]});
        assert.equal(s.category,categories[i]);
        assert.equal(new Set(s.choices).size,4);
        assert.deepEqual(Rules.restore(s),s);
    }
}
const custom={...config,custom:true,hint:'Am Meer',words:['Boot','Fisch','Strand','Rote Boje']};
for (const bad of [{lang:'other'},{topics:[]},{topics:[11]},{topics:[0,0]},{limit:6},{limit:0},{limit:1.5},
    {words:custom.words.slice(1)},{words:[...custom.words,'boot']},{words:[...custom.words,'a'.repeat(33)]},
    {words:Array.from({length:101},(_,i)=>String(i))}]) {
    assert.throws(()=>Rules.deal(names,2,1,'',{...custom,...bad}));
}
for (let limit=1;limit<=5;limit++) {
    const s=Rules.deal(names,7,10,'Boot',{...custom,limit});
    assert.notEqual(s.word,'Boot');
    assert.deepEqual(new Set(s.choices),new Set(custom.words));
    const fake=Rules.view(s,s.fake);
    assert.equal(fake.limit,limit);
    assert.equal(fake.category,custom.hint);
    assert.equal(fake.clue,null);
    assert.ok(!JSON.stringify(fake).includes('Boot'));
    const draw={type:'draw',id:s.id,lines:Array(limit).fill([10,20])};
    const i=Rules.artist(s);
    assert.equal(Rules.move(s,i,{...draw,lines:[...draw.lines,[30,40]]}),s);
    const next=Rules.move(s,i,draw);
    assert.equal(next.marks.length,1);
    assert.deepEqual(Rules.restore(next),next);
}
assert.deepEqual(Rules.parseWords(' Boot ;\nFisch,   Rote   Boje, Boot, fisch, '),['Boot','fisch','Rote Boje']);
for (const words of [custom.words,[...custom.words,'Wal','Hai','Qualle']]) {
    let used=[],last;
    for(let i=0;i<words.length*6;i++) {
        const s=Rules.deal(names,123*i,i,used,{...custom,words});
        assert.equal(s.used.length,i%words.length+1);
        assert.equal(new Set(s.used).size,s.used.length);
        assert.notEqual(s.word,last);
        assert.ok(s.choices.includes(s.word));
        assert.equal(new Set(s.choices).size,4);
        assert.deepEqual(Rules.restore(s),s);
        assert.ok(!('used' in Rules.view(s,s.fake)));
        used=s.used;
        last=s.word;
    }
}
// Run past a full selection of two topics. No answer repeats until both run out.
let historyWords=[];
for(let i=0;i<29;i++) {
    const s=Rules.deal(names,i*17,i,historyWords,{...config,lang:'de',topics:[0,1]});
    assert.ok(['Tiere','Meer'].includes(s.category));
    assert.equal(s.used.length,i%28+1);
    assert.equal(new Set(s.used).size,s.used.length);
    historyWords=s.used;
}
const old=Rules.deal(names,4,9);
const legacy={...old};
for(const key of ['limit','custom','lang','used']) delete legacy[key];
const prior={...old};
delete prior.used;
assert.deepEqual(Rules.restore(legacy),prior);
assert.equal(Rules.restore({...old,category:'constructor'}),null);
assert.equal(Rules.restore({...old,limit:8}),null);

// Exercise the room storage functions with browser storage and history in memory.
// Guests keep their own seat and draft. A host needs a snapshot without live connections.
const disk=new Map(), location={href:'https://example.test/games/fake_artist.html'};
const history={replaceState(_state,_title,url){location.href=url.href;}};
const storage=page.slice(page.indexOf('const validCode='),page.indexOf('function setupOnline('));
const browser=Function('Rules','read','save','location','history',`
    let room, state, settings;
    ${storage}
    return {seatFor,forgetSeat,remember(r,s,c) {room=r; state=s; settings=c; rememberRoom();}};
`)(Rules,k=>disk.get(k),(k,v)=>v==null?disk.delete(k):disk.set(k,structuredClone(v)),location,history);
const guest={code:'ABCDEF',host:false,name:'Bo',token:'A'.repeat(24),pending:{id:3,lines}};
const host={code:'FEDCBA',host:true,name:'Ada',token:'B'.repeat(24)};
host.seats=[host,{...guest,conn:{send(){}}}];
browser.remember(guest,old,custom);
assert.equal(location.href,'https://example.test/games/fake_artist.html?room=ABCDEF');
const {until,...seat}=browser.seatFor(guest.code);
assert.deepEqual(seat,guest);
assert.ok(until>Date.now() && until<=Date.now()+12*3600000);
browser.remember(host,old,custom);
const restored=browser.seatFor(host.code);
assert.deepEqual(restored.state,old);
assert.deepEqual(restored.config,custom);
assert.deepEqual(restored.seats[1],{name:guest.name,token:guest.token});
browser.forgetSeat(guest);
assert.equal(browser.seatFor(guest.code),undefined);
disk.get('fakeArtist.rooms')[0].until=1;
assert.equal(browser.seatFor(host.code),undefined);
assert.equal(disk.has('fakeArtist.rooms'),false);

// Feed the host the same messages as a data channel. Room membership can change
// during the result screen, but the drawing, tally and winner must stay intact.
const transport=page.slice(page.indexOf('function welcome('),page.indexOf('async function copyInvite('));
const serve=Function('Rules','room','settings','location',`
    let state=null;
    const watchConnection=()=>{}, rememberRoom=()=>{}, update=()=>{}, summary=()=>'';
    ${transport}
    return {inviteLink,join(conn){welcome(room,conn);},start(s){state=s;broadcast();}};
`)(Rules,{code:'ABCDEF',seats:[{name:'Ada',token:'A'.repeat(24)}]},custom,
    new URL('https://example.test/games/fake_artist.html?other=1#fragment'));
assert.equal(serve.inviteLink(),'https://example.test/games/fake_artist.html?room=ABCDEF');
function connect(name,token) {
    const events={};
    const channel={
        open:true, on(type,fn){events[type]=fn;}, send(m){this.last=m;},
        close(){this.open=false;events.close();}, leave(){events.data({type:'leave'});}
    };
    serve.join(channel);
    events.data({type:'hello',name,token:token.repeat(24)});
    return channel;
}
const bo=connect('Bo','B'),cal=connect('Cal','C');
const round=Rules.deal(names.slice(0,3),42,9,'',custom);
serve.start(round);
assert.deepEqual(cal.last.game,Rules.view(round,2));
assert.ok(!('token' in bo.last || 'words' in bo.last));
bo.close();
assert.deepEqual(cal.last.missing,['Bo']);
const returned=connect('Bo','B');
assert.deepEqual(returned.last.game,Rules.view(round,1));
assert.deepEqual(cal.last.missing,[]);
returned.leave();
assert.equal(cal.last.game,null);
const dee=connect('Dee','D');
const finished={...Rules.deal(['Ada','Cal','Dee'],1,10),phase:'end',votes:[1,2,0]};
serve.start(finished);
dee.leave();
assert.deepEqual(cal.last.names,['Ada','Cal']);
assert.deepEqual(cal.last.game,Rules.view(finished,1));

for (let seed = 0; seed < 700; seed++) {
    const n = 3 + seed % 6, seats = names.slice(0,n);
    const shuffle = seed * 6133039;
    let s = Rules.deal(seats, shuffle, seed);
    const {id,fake,word} = s;
    assert.deepEqual(s, Rules.deal(seats,shuffle,id));
    assert.notEqual(word, Rules.deal(seats,shuffle,id,word).word);
    assert.equal(new Set(s.choices).size,4);
    for (let i=0; i<n; i++) {
        const v = Rules.view(s,i);
        assert.equal(v.clue, i===fake ? null : word);
        for (const k of ['word','choices','fake','votes','seed']) assert.ok(!(k in v));
        const artist = Rules.artist(s), m = {id,type:'draw',lines};
        assert.equal(Rules.move(s, (artist+1)%n, m), s);
        assert.equal(Rules.move(s, artist, {...m,id:id+1}), s);
        s = Rules.move(s, artist, m);
        assert.deepEqual(Rules.restore(s),s);
        assert.equal(Rules.move(s, artist,m),s);
    }
    assert.equal(s.phase,'vote');
    assert.equal(new Set(s.marks.map(m=>m.i)).size,n);
    assert.equal(Rules.restore({...s,word:'not a word'}),null);
    const ballot = target => ({id,type:'vote',target});
    let tie=s, miss=s;
    for (let i=0; i<n; i++) {
        assert.equal(Rules.move(s,i,ballot(i)),s);
        assert.equal(Rules.move(s,i,ballot(n)),s);
        tie = Rules.move(tie,i,ballot((i+1)%n));
        const other = (fake+1)%n;
        miss = Rules.move(miss,i,ballot(i===other ? fake : other));
        s = Rules.move(s,i,ballot(i===fake ? other : fake));
        assert.equal(Rules.move(s,i,ballot((i+1)%n)),s);
        assert.deepEqual(Rules.restore(s),s);
        const v = Rules.view(s,0);
        assert.ok(!('votes' in v || 'counts' in v || 'word' in v));
    }
    assert.equal(tie.phase,'end');
    assert.equal(Rules.view(tie,0).top.length,n);
    assert.equal(miss.phase,'end');
    assert.notEqual(Rules.view(miss,0).top[0],fake);
    assert.equal(s.phase,'guess');
    assert.ok(!('choices' in Rules.view(s,(fake+1)%n)));
    assert.ok(Rules.view(s,fake).choices.includes(word));
    const guess = {id,type:'guess',word};
    assert.equal(Rules.move(s,(fake+1)%n,guess),s);
    assert.equal(Rules.move(s,fake,{...guess,word:'no'}),s);
    for (const w of s.choices) {
        const result = Rules.move(s,fake,{...guess,word:w});
        assert.equal(result.phase,'end');
        assert.equal(Rules.view(result,0).guess,w);
        assert.equal(Rules.view(result,0).word,word);
        assert.equal(Rules.move(result,fake,guess),result);
        assert.deepEqual(Rules.restore(result),result);
    }
}
console.log('Fake Artist: 44 topic decks, custom words, stroke limits, 700 deals, 3–8 seats, privacy, invalid moves, votes, guesses, reconnects, departures and saves passed.');

// A real shared-device round. All resources come from this checkout.
if (process.argv.includes('--browser')) {
    const {createRequire}=await import('node:module');
    const {chromium}=createRequire(import.meta.url)('playwright');
    const browser=await chromium.launch();
    try {
        const tab=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'});
        const errors=[];
        tab.on('pageerror',e=>errors.push(e.message));
        await tab.route('**/*',route=>{
            const {pathname}=new URL(route.request().url());
            if (pathname==='/games/fake_artist.html') return route.fulfill({contentType:'text/html',body:page});
            if (['/onetab.js','/awake.js','/related.js'].includes(pathname))
                return route.fulfill({contentType:'text/javascript',body:readFileSync(new URL('..'+pathname,import.meta.url))});
            return route.abort();
        });
        await tab.goto('https://example.test/games/fake_artist.html');
        const tap=id=>tab.locator('#'+id).tap();
        const point=(x,y)=>tab.locator('#paper').evaluate((paper,[x,y])=>{
            const p=new DOMPoint(x,y).matrixTransform(paper.getScreenCTM());
            return {x:p.x,y:p.y};
        },[x,y]);
        const touch=async (x,y)=>{const p=await point(x,y);await tab.touchscreen.tap(p.x,p.y);};
        const conceal=()=>tab.evaluate(()=>{
            Object.defineProperty(document,'hidden',{value:true,configurable:true});
            document.dispatchEvent(new Event('visibilitychange'));
            delete document.hidden;
        });
        await tap('local');
        await tab.locator('#localForm button.primary').tap();
        const order=[];
        for(let turn=0;turn<3;turn++) {
            await tap('ready');
            if(!turn) {
                await conceal();
                assert.ok(await tab.isVisible('#ready'));
                await tap('ready');
            }
            await tap('hideClue');
            order.push(await tab.evaluate(()=>current.me));
            if(!turn) {
                await touch(300,80);
                await tap('undo');
                assert.ok(await tab.isDisabled('#commit'));
                await tap('redo');
                assert.equal(await tab.locator('#paper path').count(),1);
                await tab.keyboard.press('Control+z');
                await tab.keyboard.press('Control+Shift+z');
                assert.equal(await tab.locator('#paper path').count(),1);
                await tap('undo');
            }
            const y=120+turn*120;
            for(const x of [100,500]) {
                const p=await point(x,y);
                await tab.mouse.move(p.x,p.y);
                if(x===100) await tab.mouse.down();
            }
            await tab.mouse.up();
            assert.ok(await tab.isDisabled('#redo'));
            await tap('commit');
        }
        // Select lines by touch, including a near miss, without sending a vote.
        for(let i=0;i<3;i++) {
            const target=(i+1)%3;
            await tap('ready');
            await touch(300,120+120*order.indexOf(i));
            assert.ok(await tab.isDisabled('#vote'));
            const y=120+120*order.indexOf(target);
            await touch(300,y+9);
            assert.equal(await tab.locator('.pick[aria-pressed=true]').getAttribute('data-id'),String(target));
            if(!i) {
                await conceal();
                await tap('ready');
                assert.ok(await tab.isDisabled('#vote'));
                await touch(300,y);
            }
            assert.equal(await tab.evaluate(()=>state.votes.filter(x=>x!==null).length),i);
            await tap('vote');
        }
        await tap('replay');
        await tab.locator('#artist').waitFor();
        await tap('replay');
        assert.equal(await tab.locator('#paper path').evaluateAll(ps=>ps.filter(p=>getComputedStyle(p).visibility==='visible').length),3);
        await touch(300,120);
        const file=tab.waitForEvent('download');
        await tap('download');
        const png=readFileSync(await (await file).path());
        assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1800,1560]);
        const complete=await tab.evaluate(async data=>{
            const img=new Image();
            img.src='data:image/png;base64,'+data;
            await img.decode();
            const ctx=document.createElement('canvas').getContext('2d');
            return current.marks.every(({i},k)=>{
                ctx.drawImage(img,900,360*(k+1),1,1,0,0,1,1);
                const pixel=ctx.getImageData(0,0,1,1).data;
                return '#'+[...pixel.slice(0,3)].map(n=>n.toString(16).padStart(2,'0')).join('')===ink[i];
            });
        },png.toString('base64'));
        assert.ok(complete);
        assert.deepEqual(errors,[]);
        console.log('Fake Artist browser: undo, redo, private handoff, stroke selection, replay and complete PNG passed.');
    } finally {await browser.close();}
}
