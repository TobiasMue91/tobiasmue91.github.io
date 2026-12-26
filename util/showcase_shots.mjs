// How each game of the showcase is played while util/showcase.mjs films it. All fields are optional:
//
// start(page)  in real time; then time is held still and moves in steps of 1/60 s
// warm, len    steps nobody sees, then seconds of film
// begin        the second of the film the clip starts with, its beginning goes to the end: the still picture shows that moment
// bot(n)       gives code to run in the page before step n (n < 0 while warming up); `t` in it counts the steps from 1
// act(n, page) uses the mouse instead
// speed        steps of the game per step of the film (2: twice as fast)
// init, query, css, swap: code before the page's own, its address after the name, extra CSS, text replaced as it is served
// size, dpr    another window (16:9) and the pixels in it; crop [x, y, width]: only this part of the picture
// sees         draw the unseen steps, too (a game that reckons on the graphics card; window.__shown says which are filmed)
// inner        the game sits in a frame of its own; settle: milliseconds before anything happens
import dot from './dot/shots.mjs';

// a game the trailer in util/dot already knows how to play: its bot counts its steps in T
const dotted = (name, more) => { const {swap, css, start, bot} = dot[name]; return {swap, css, start, bot: () => `window.T=t;${bot || ''}`, ...more}; };
const press = (code, up) => `dispatchEvent(new KeyboardEvent('key${up ? 'up' : 'down'}',{code:'${code}',key:'${code}',bubbles:true}));`;
const key = (n, at, code, up) => n === at ? press(code, up) : '';
const click = (name, wait = 500) => async p => { await p.getByRole('button', {name}).first().click(); await p.waitForTimeout(wait); };
// drags of the mouse: from step n0, x0 y0 to x1 y1 in so many steps
const drags = list => async (n, p) => { for (const [n0, x0, y0, x1, y1, k] of list) { if (n === n0) { await p.mouse.move(x0, y0); await p.mouse.down(); } else if (n > n0 && n <= n0 + k) { const f = (n - n0) / k; await p.mouse.move(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f); if (n === n0 + k) await p.mouse.up(); } } };

export default {
    // ---- worlds ----
    // a real start: through the stone arch, then down along the shore
    lanternwind: {settle: 5000, warm: 840, len: 9, css: '#hint,#msg,#message,.msg{opacity:0!important}', start: p => p.evaluate(() => document.querySelector('#play').click()),
        bot: n => key(n, 370, 'ArrowLeft') + key(n, 425, 'ArrowLeft', 1)},
    timberbound: {settle: 4000, warm: 485, len: 7, css: '#menu,#ability-bar,#objective,#achievement-banner,#toast-stack{display:none!important}', swap: [['        function fellTree(tree){', '        window.__in=s=>eval(s);function fellTree(tree){']],
        start: async p => { await p.waitForFunction(() => !document.querySelector('#play-btn').disabled, null, {timeout: 60000}); await p.evaluate(() => __in("$('play-btn').click()")); await p.waitForTimeout(500); await p.evaluate(() => __in("$('menu').classList.add('hidden');sessionStarted=true;locked=true;state.axe=2")); },
        // turns to the nearest trunk, walks up and holds the button, tree after tree
        bot: () => `window.__cut?__cut():__in(\`window.__cut=()=>{mouseDown=true;let t=window.__t;if(!t||!treePresent(t)){const far=t=>t.getWorldPosition(new THREE.Vector3()).distanceTo(player.pos),turn=t=>Math.abs(Math.atan2(Math.sin(to(t)-player.yaw),Math.cos(to(t)-player.yaw)));const to=t=>{const w=t.getWorldPosition(new THREE.Vector3()).sub(player.pos);return Math.atan2(-w.x,-w.z)};t=window.__t=trees.filter(t=>treePresent(t)&&t.userData.biome===0&&!t.userData.legendary&&far(t)<16).sort((a,b)=>far(a)+6*turn(a)-far(b)-6*turn(b))[0]}if(!t)return;const w=t.getWorldPosition(new THREE.Vector3()).sub(player.pos),yaw=Math.atan2(-w.x,-w.z),d=Math.atan2(Math.sin(yaw-player.yaw),Math.cos(yaw-player.yaw));player.yaw+=Math.max(-.045,Math.min(.045,d*.12));player.pitch+=(.1-player.pitch)*.05;keys.w=Math.hypot(w.x,w.z)>3.4&&Math.abs(d)<.5}\`)`},
    redshift: dotted('redshift', {warm: 330, len: 7, css: '#rail,#pause{opacity:0!important}'}),
    // a house goes up on the nearest level lawn while the sun goes down, block by block
    webcraft: {settle: 6000, begin: 7.6, swap: [['flashes.push({x: e.x', '0 && flashes.push({x: e.x']], warm: 40, len: 9, query: '?seed=7', css: '#hint,.hint,#title,#pause,#pausebtn,#hotbar,#itemname{display:none!important}', start: async p => {
        await p.evaluate(() => { LANTERN.begin(); LANTERN.setTime(.575); }); await p.waitForTimeout(1500);
        await p.evaluate(() => {
            const {sim} = LANTERN, w = sim.world, B = {GRASS: 1, LOG: 5, PLANK: 7, GLASS: 8, BRICK: 9, TORCH: 12}, spots = [], flat = (x, z, X, Z) => { const h = w.topY(x, z); for (let a = x; a < X; a++) for (let b = z; b < Z; b++) if (w.topY(a, b) !== h || w.get(a, h, b) !== B.GRASS) return 0; return h; };
            const px = Math.floor(sim.p.x), pz = Math.floor(sim.p.z);
            for (let x = px - 26; x < px + 26; x++) for (let z = pz - 26; z < pz + 26; z++) { const h = flat(x, z, x + 5, z + 4); if (!h || Math.hypot(x + 2 - px, z + 2 - pz) < 14) continue; for (const [sx, sz] of [[-4, -5], [8, -5], [-4, 8], [8, 8]]) { let free = 0; for (let k = 0; k < 9; k++) { const X = Math.round(x + sx + (2 - sx) * k / 12), Z = Math.round(z + sz + (2 - sz) * k / 12); free += Math.abs(w.topY(X, Z) - h) <= 1; } if (free > 8) spots.push([Math.hypot(x - px, z - pz), x, z, h, x + sx, z + sz]); } }
            const [, x, z, h, ex, ez] = window.__spot = spots.sort((a, b) => a[0] - b[0])[0], list = window.__house = [], put = (a, y, b, id) => list.push([x + a, h + 1 + y, z + b, id]), front = ez < z ? 0 : 3, side = ex < x ? 0 : 4;
            for (let y = 0; y < 3; y++) for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) { if (a % 4 && b % 3) continue; if (b === front && a === 2 && y < 2) continue; const corner = !(a % 4) && !(b % 3), pane = y === 1 && (b === front && a % 2 || a === side && !corner); put(a, y, b, corner ? B.LOG : pane ? B.GLASS : B.PLANK); }
            for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) put(a, 3, b, B.BRICK); for (let a = 0; a < 5; a++) for (const b of [1, 2]) put(a, 4, b, B.BRICK);
            for (const a of [0, 4]) put(a, 0, front ? 4 : -1, B.TORCH); put(side ? 5 : -1, 0, 1, B.TORCH); put(side ? 5 : -1, 0, 2, B.TORCH);
            Object.assign(sim.p, {x: ex + .5, z: ez + .5, y: w.topY(ex, ez) + 1.01, vx: 0, vz: 0, vy: 0, yaw: Math.atan2(-(x + 2.5 - ex - .5), -(z + 2 - ez - .5)), pitch: .02}); sim.mobs.length = 0;
        }); await p.waitForTimeout(2500); },
        bot: n => (n === -40 ? 'const p=LANTERN.sim.p;window.__yaw=p.yaw;' : '') + `const s=LANTERN.sim;s.mobs.length=0;s.p.yaw=__yaw+.12*Math.sin(t/90);s.p.pitch=.03+.03*Math.sin(t/60);${n % 6 === 0 && n > -40 ? 'const b=__house.shift();if(b){s.sel=b[3]===12?0:1;s.placeAt(b[0],b[1],b[2],{id:b[3],n:9})}' : ''}LANTERN.setTime(.575+Math.max(0,${n})*.00012);`},

    // ---- sport ----
    blind_crest: {warm: 30, len: 7, init: "localStorage['blind_crest.v3'] = JSON.stringify({v: 3, set: {sound: false, ghosts: 'all'}, seen: {gas: 1, steer: 1, brake: 1, drift: 1, air: 1}})",
        start: async p => { await p.waitForFunction(() => window.__bc && __bc.T); await p.evaluate(() => { window.__bcAuto = {o: __bc.BC.SKILLS[8]}; return __bc.drive('b3'); });
            await p.evaluate(() => { window.__bcHold = window.__bcBlind = 1; for (let n = 0; n < 3000 && !(__bc.run.t > 3.4); n++) __bc.step(1 / 60); window.__bcHold = window.__bcBlind = 0; }); }},
    sunset_hoops: dotted('hoops', {sees: 1, warm: 12, len: 6, bot: () => "if(__phase()==='ready'&&t%60===20)__shoot()"}),
    curling: dotted('curling', {warm: 170, len: 6, speed: 2}),
    nine_holes: dotted('nine_holes', {warm: 45, len: 5, query: '?seed=pier', css: '#hint{display:none!important}'}),
    fresh_oil: {begin: 2.2, settle: 4000, query: '#dev', warm: 75, len: 6, start: async p => { await p.evaluate(() => K.newGame(0, 1)); await p.waitForTimeout(1500); }, bot: () => "if(K.phase==='aim'&&t%50===0)K.throwBall(.3,0)"},
    pingu_throw: {warm: 62, len: 7, swap: [['function press() {', 'window.__pingu={get S(){return S},get mode(){return mode},Core,press};function press() {']],
        bot: () => "const g=__pingu;if(t===20)g.press();if(g.mode==='dive'&&!g.S.swung&&g.S.b.y<=g.Core.SWEET_Y+.12)g.press()"},

    // ---- action ----
    // the computer plays both sides
    worms: {begin: 1.8, warm: 390, len: 7, init: `localStorage.setItem('worms:setup',JSON.stringify({teams:[{cpu:true,level:'hard'},{cpu:true,level:'hard'}],worms:4,time:45}))`, start: p => p.evaluate(() => startMatch('sunny-turnip-11'))},
    peggle: {crop: [345, 40, 640], dpr: 1.6, warm: 60, len: 7, act: async (n, p) => { if ((n + 60) % 200 === 10) await p.mouse.move(560, 420); if ((n + 60) % 200 === 40) await p.mouse.click(560, 420); }},
    void: dotted('void', {warm: 1500, len: 7}),
    icy_tower: {warm: 420, len: 7, start: click(/climb/i),
        // the good player of test/icy_tower.mjs, on the keys
        bot: () => `if(t%3===0&&state==='play'){const T=Tower,o=window.__o||={go:1,fl:null,k:{}},f0=S.on>=0;let dir=o.go,jump=false;if(f0){const f=T.floor(S,S.on),L=f.x-S.x,E=f.x+f.w-S.x,room=o.go>0?E:-L,v=Math.abs(S.vx);if(!S.vx)dir=o.go=E>-L?1:-1;jump=v>540||(f.w>380?room<30&&!S.hit:room<28+v*.05||S.jumps&&S.fuse<.8)}else if(S.vy<300){let b=null;const n0=Math.floor((S.y-5)/T.GAP);for(let n=n0;n>n0-4&&n>=0;n--){const f=T.floor(S,n);if(f.t===0)continue;const q=(S.vy+Math.sqrt(S.vy*S.vy+4400*Math.max(0,S.y-n*T.GAP)))/2200,lo=T.WALL+10,hi=T.W-lo,c=f.x+f.w/2;let x=S.x+S.vx*q;if(x>hi)x=hi-(x-hi)*.8;if(x<lo)x=lo+(lo-x)*.8;const cost=Math.abs(c-x)-f.w/2+(S.last>=n-1?60:0)+(n0-n)*25;if(!b||cost<b.cost)b={cost,d:Math.sign(c-x)||1,inside:Math.abs(c-x)<f.w/2-8}}if(b)dir=b.inside?o.go:b.d}if(S.hit&&o.fl!==S.hit){o.fl=S.hit;dir=o.go=-S.hit.side}if(!f0&&Math.abs(S.vx)>120)o.go=Math.sign(S.vx);const set=(c,on)=>{if(!!o.k[c]===on)return;o.k[c]=on;dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code:c,key:c,bubbles:true}))};set('ArrowLeft',dir<0);set('ArrowRight',dir>0);set('Space',jump)}`},
    // the run test/sprocket.mjs has recorded for the first room
    sprocket: {warm: 270, len: 7, crop: [200, 150, 960], dpr: 1.2, init: `fetch('/test/sprocket.runs.json').then(r=>r.json()).then(r=>window.__run=r[0].flatMap(([c,k])=>Array(k).fill(c)))`, start: async p => { await p.waitForTimeout(500); await p.evaluate(() => __sprocket.play(0, __run)); }},
    missile_command: {warm: 420, len: 7, start: async p => { await p.mouse.click(640, 300); await p.waitForTimeout(300); }, act: async (n, p) => { if (n % 28 === 0) await p.mouse.click(200 + (n + 500) * 7 % 880, 200 + (n + 500) * 3 % 160); }},
    // a fair hunter, up to the moment the giant comes up, 27 seconds into moor 4
    moorhuhn: {begin: 1.9, warm: 1660, len: 7, start: async p => { await p.waitForFunction(() => UI.mode === 'title', null, {timeout: 90000}); await p.evaluate(() => { UI.start('4'); }); },
        bot: () => "if(UI.mode==='hunt'){const h=UI.h,m=UI.mouse,o=window.__o||={x:640,y:300,n:0};if(!h.ammo)Core.reload(h);let b=h.birds.find(b=>b.id===o.id&&b.up&&!b.dead);const see=b=>{const q=Gfx.project(...Core.heart(b).slice(0,3));return q&&q[0]>120&&q[0]<1160&&q[1]>90&&q[1]<600?q:null},g=h.birds.find(b=>b.kind==='giant'&&b.up&&b.age>.9);if(g)b=g;if(!b||!see(b)){const l=h.birds.filter(b=>b.up&&b.kind!=='giant'&&see(b)).sort((a,b)=>{const d=b=>{const q=see(b);return Math.hypot(q[0]-o.x,q[1]-o.y)+b.band*60};return d(a)-d(b)});b=l[0]}if(b){o.id=b.id;const q=see(b);if(q){o.x+=(q[0]-o.x)*.13;o.y+=(q[1]-o.y)*.13;if(++o.n>34&&h.ammo&&Math.hypot(q[0]-o.x,q[1]-o.y)<9){UI.shoot(o.x,o.y,false);o.n=0}}}m.on=false;m.x=o.x;m.y=o.y}"},

    // ---- puzzles ----
    mystery_ai: {settle: 2000, size: [768, 432], dpr: 5 / 3, warm: 60, len: 8, start: async p => { await p.click('#go'); await p.waitForTimeout(1500); await p.click('#bskip'); },
        act: async (n, p) => { if (n >= 120 && n % 120 === 0) await p.evaluate(k => document.querySelectorAll('#cast .chip')[k]?.click(), n / 120); }},
    // the evening runs backwards, from midnight to sunset
    one_evening: {settle: 5000, warm: 60, len: 7, crop: [290, 70, 600], dpr: 1.4, query: '?debug', css: '#hint,#top,#intro{display:none!important}', start: async p => { await p.evaluate(() => OE.begin()); await p.waitForTimeout(3000); }, bot: n => `OE.set(Math.max(4,278-Math.max(0,${n})*.655))`},
    // the last pieces go home, and the picture comes to life
    jigsaw: {warm: 20, len: 8, css: '#card{display:none!important}', start: async p => { await p.click('#go'); await p.waitForTimeout(2500); await p.evaluate(() => {
        const keep = P.lumps.filter(l => l.ids.length === 1).slice(0, 3), stay = new Set(keep.map(l => l.ids[0])), rest = [...Array(P.n).keys()].filter(i => !stay.has(i));
        P.tray = []; P.board = new Set(rest); pressBoard(rest); P.lumps = keep; refilter(); camHome(true); window.__last = keep.slice();
    }); },
        bot: n => `{const k=Math.floor((${n}+20)/55),f=((${n}+20)%55)/40,l=__last[k];if(l&&f===0){const c=P.centre(l),x=c[0]*cam.z+cam.x,y=c[1]*cam.z+cam.y;window.__a=[x,y,x-l.x*cam.z,y-l.y*cam.z];grab(l,1,x,y,false)}if(l&&held&&f<=1){const e=f*f*(3-2*f);held.x=__a[0]+(__a[2]-__a[0])*e;held.y=__a[1]+(__a[3]-__a[1])*e-60*Math.sin(Math.PI*f);follow();if(f>=1)letGo()}}`},
    suika: dotted('suika', {crop: [200, 122, 900], dpr: 1.5, warm: 90, len: 6, bot: () => `window.T=t;${dot.suika.bot};if(t>200&&t%70===0)__suika.drop(90+(t*37)%250)`}),
    rubiks_cube: {warm: 40, len: 7, start: click(/^play/i), act: drags([[-20, 610, 300, 700, 270, 14], [30, 600, 420, 690, 390, 14], [80, 650, 300, 640, 420, 14], [130, 600, 360, 700, 330, 14], [180, 610, 300, 700, 270, 14], [230, 600, 420, 690, 390, 14], [280, 650, 300, 640, 420, 14], [330, 600, 360, 700, 330, 14]])},

    // ---- build, trade, lead ----
    contents_may_vary: {inner: 1, settle: 3500, dpr: 3, crop: [445, 66, 390], warm: 200, len: 5, start: async p => { await p.click('#tGo'); await p.waitForTimeout(9000); },
        act: async (n, p) => { if (n === -200) { await p.mouse.move(600, 300); await p.mouse.down(); } if (n % 4 === 0) await p.mouse.move(640 + 70 * Math.sin(n / 50), 300); }},
    procession: {warm: 160, len: 8, start: click(/^start/i), bot: n => n % 80 === 0 ? "{const q=Procession;if(!q.busy){const i=t/80%4|0;i===3?q.end():q.play(0)}}" : ''},
    shopfloor: {warm: 1500, len: 6, start: async p => { await p.evaluate(() => { const g = shop.g; g.order = 4; shop.Core.restore(g, [['furnace', 0, 0, 0], ['belt', 2, 0, 0], ['belt', 3, 0, 0], ['belt', 4, 0, 1], ['roller', 4, 1, 0], ['belt', 0, 2, 3], ['furnace', 1, 2, 0], ['split', 3, 2, 0], ['belt', 6, 2, 0], ['belt', 7, 2, 0], ['belt', 8, 2, 0], ['press', 9, 2, 0], ['split', 0, 3, 0], ['lathe', 3, 3, 0], ['belt', 11, 3, 0], ['belt', 5, 4, 0], ['belt', 6, 4, 0], ['belt', 7, 4, 0], ['belt', 8, 4, 0], ['belt', 9, 4, 0], ['belt', 10, 4, 0], ['belt', 11, 4, 1], ['belt', 3, 5, 3], ['belt', 11, 5, 1], ['belt', 0, 6, 0], ['furnace', 1, 6, 0], ['belt', 3, 6, 3], ['belt', 11, 6, 0]]); }); await p.click('#go'); }},
    liquid_war: {sees: 1, warm: 300, len: 7, start: click(/^play/i, 300), bot: n => n % 20 === 0 ? "{const c=document.querySelector('canvas');for(const k of ['pointermove','pointerdown'])c.dispatchEvent(new PointerEvent(k,{bubbles:true,clientX:760+90*Math.sin(t/60),clientY:360+120*Math.cos(t/45),pointerId:1,pointerType:'mouse'}))}" : ''},

    // ---- to poke at ----
    watershed: {settle: 3000, sees: 1, swap: [['paint(W, H, film ? 0 : ring)', '(window.__shown ?? true) && paint(W, H, film ? 0 : ring)']], warm: 170, len: 7, query: '?seed=glenwater', css: '#name,#side,#hint,#tray,#note,#meter{display:none!important}',
        start: p => p.evaluate(() => { watershed.setRain(1); watershed.setTempo(2); Object.assign(watershed.cam, {zoomTo: .54, pitchTo: .45, yawTo: -.46, tx: 120, ty: 114}); }), bot: n => 'watershed.cam.yawTo+=.0009'},
    // a herd some generations on, when they have learned to run
    menagerie: {query: '?seed=8', swap: [['function finish(){', 'window.__men={get S(){return S},skip,stopSkip};function finish(){']], warm: 500, len: 9.2, begin: 5, css: '#say{visibility:hidden}#legend,#menuBtn,#keptBtn{opacity:0!important}',
        // the generations that learn it go by unseen, then a race: the first one stumbles, the next falls right before the flag
        start: async p => { await p.click('#go'); await p.waitForTimeout(1200); await p.evaluate(() => new Promise(done => { __men.skip(); const t = setInterval(() => { if (__men.S.best >= 9.5 || __men.S.pop.gen > 30) { clearInterval(t); __men.stopSkip(); done(); } }, 10); })); await p.waitForTimeout(300); }},
    hummingbird: {warm: 330, len: 7, start: async p => { await p.evaluate(() => hand()); await p.waitForTimeout(600); await p.evaluate(() => start()); await p.waitForTimeout(300); },
        // follows the vine, a little late, as a hand does
        bot: () => "if(mode==='play'&&notes){let r=(time+.12)/tempo,i=0;while(i<notes.length-1&&r>=notes[i].length)r-=notes[i++].length;target=notes[i].pitch}"},
    chain_reaction: {warm: 100, len: 6, start: async p => { await p.getByText('Free dive').click(); await p.waitForTimeout(500); }, act: async (n, p) => { if (n === -45) await p.mouse.click(640, 360); }},
    fishing: {warm: 40, len: 7, crop: [300, 0, 980], dpr: 1.4, start: p => p.evaluate(() => { const {S, st, prefs} = __salt, x = st.boat + st.W * .2; prefs.taught |= 1; st.clock = .3;
        const f = S.spawn(st, true, S.BY.pollack); Object.assign(f, {x, y: 7, cm: 78}); S.cast(st, x, 7); Object.assign(st.line, {phase: 'set', hookY: 7, fish: f.id}); f.state = 'bite'; S.tap(st); }),
        bot: () => "const {S,st}=__salt;S.hold(st,['rest','air'].includes(st.line.mode))"}
};
