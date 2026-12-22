// What is filmed: real games, played by small bots, and where their ball is.
//
// url     the page                          swap    text replaced in the page as it is served, to reach into closures
// start   presses play (real time)          bot     runs in the page before every 1/60 s
// ready   true when filming may begin       track   the ball: [x, y, radius] in CSS pixels
// len     frames filmed                     speed   how many ticks per filmed frame
export default {
    pong: {url: 'games/pong.html', swap: [['window.__pong = {', 'window.__pong = {get Lo() {return Lo;}, P, BR, flightHeight, ']], css: '#menu,.layer{display:none!important}',
        ready: "T>90&&__pong.S.phase==='rally'&&__pong.S.ball.v>20&&__pong.S.ball.vv>0&&__pong.S.ball.v<60",
        track: '(()=>{const o=__pong,b=o.S.ball,[x,y]=o.P(b.u,b.v);return[x,y-o.flightHeight()*.25*o.Lo.s,o.BR*o.Lo.s*1.15]})()'},
    breakout: {url: 'games/breakout.html', swap: [['window.__vigil = {', 'window.__vigil = {get L() {return L;}, ']],
        start: async p => { await p.mouse.move(960, 700); await p.waitForTimeout(1200); await p.mouse.click(960, 700); await p.waitForTimeout(900); await p.mouse.click(960, 700); },
        bot: "const s=__vigil.state,b=s.balls[0];if(s.mode==='serve')__vigil.V.launch(s);if(b)s.paddle.x=Math.max(40,Math.min(360,b.x+18*Math.sin(T/17)))",
        ready: '__vigil.state.balls.length&&__vigil.state.balls[0].vy<0&&__vigil.state.balls[0].y>380&&T>30',
        track: '(()=>{const L=__vigil.L,b=__vigil.state.balls[0]||{x:0,y:0};return[L.fx+b.x*L.k,L.fy+b.y*L.k,6*L.k]})()'},
    nine_holes: {url: 'games/nine_holes.html', css: '#card,#tools,#say{visibility:hidden}',
        start: async p => { await p.click('#bPlay'); await p.waitForTimeout(1500); },
        bot: "if(G.mode==='aim'&&!window.hit&&T>40){window.hit=1;const h=G.hole,A=(h.aces||[]).map(([a,p])=>[a,p,Core.sim(h,h.tee.x,h.tee.y,a,p,true).path.length]).sort((a,b)=>a[2]-b[2]);if(!A.length)window.hit=0;else putt(A[0][0],A[0][1]);}", ready: 'window.hit===1',
        track: '(()=>{const [x,y]=w2s(G.ball.x,G.ball.y);return[x,y,Core.K.BALL_R*V.s]})()', len: 150},
    'pool': {url: 'games/8-ball.html', swap: [['window.__pool = {', 'window.__pool = {toScreen, get M() {return M;}, ']],
        start: async p => { await p.evaluate(() => __pool.start({mode: 'duo'})); await p.waitForTimeout(1500); },
        bot: 'if(T===20){const b=__pool.G.S.balls,t=b.filter(x=>x!==b[0]).sort((p,q)=>Math.hypot(p.x-b[0].x,p.y-b[0].y)-Math.hypot(q.x-b[0].x,q.y-b[0].y))[0];__pool.shoot(Math.atan2(t.y-b[0].y+.12*0,t.x-b[0].x),1)}', ready: 'T>22',
        track: '(()=>{const b=__pool.G.S.balls[0],[x,y]=__pool.cueScreen(),M=__pool.M;return[x,y,(b.r||__pool.Core.R||__pool.Core.K&&__pool.Core.K.R||11)*Math.hypot(M.a,M.b)]})()', len: 120},
    curling: {url: 'games/curling.html', start: async p => { await p.evaluate(() => bonspiel.go('match', 0)); await p.waitForTimeout(3000); },
        bot: "const b=bonspiel.s;if(b.phase==='call'&&b.human&&!window.held){window.held=1;bonspiel.mark(.2,17.6);bonspiel.press()}if(b.phase==='hold'&&b.heldY>=17.5){bonspiel.letGo();window.go=T;bonspiel.sweepOn(true)}",
        ready: "window.go&&bonspiel.s.live&&bonspiel.s.live.y>12.9", track: "(()=>{const s=bonspiel.s,l=s.live||s.stones.at(-1)||{x:0,y:0},[x,y]=toScreen(s.cam,l.x,l.y),e=cv.getBoundingClientRect(),k=e.width/s.cam.w;return[e.left+x*k,e.top+y*k,Core.K.SR*s.cam.s*k]})()", len: 110, speed: 3},
    pinball: {url: 'games/escapement.html', swap: [['window.__esc = {', 'window.__esc = {get K() {return K;}, R, ']],
        start: async p => { await p.click('#go'); await p.waitForTimeout(500); },
        bot: "const s=__esc.S,b=s.balls[0];if(T<56)s.plunge=true;else s.plunge=false;if(b&&!b.onPlunger){const f=b.y>985&&b.y<1075&&b.vy>-50;__esc.E.flip?(__esc.E.flip(s,'L',f&&b.x<285),__esc.E.flip(s,'R',f&&b.x>=255)):(s.flip.L=f&&b.x<285,s.flip.R=f&&b.x>=255)}",
        ready: 'T>150', len: 200, track: "(()=>{const b=__esc.S.balls[0]||{x:0,y:0},e=[...document.querySelectorAll('canvas')].sort((a,b)=>b.height-a.height)[0].getBoundingClientRect(),k=__esc.K;return[e.left+b.x*k,e.top+b.y*k,__esc.R*k]})()"},
    blobby: {url: 'games/blobby_volley.html', css: '#fsBtn,a.logo{display:none!important}', start: async p => { await p.click('#startBtn'); await p.waitForTimeout(300); },
        bot: "const g=game,b=g.blob[0],o=g.ball;held.delete('KeyA');held.delete('KeyD');held.delete('KeyW');const tx=o.x<400?o.x-14:200;if(b.x<tx-6)held.add('KeyD');if(b.x>tx+6)held.add('KeyA');if(o.x<400&&Math.abs(o.x-b.x)<60&&o.y>210&&o.y<330)held.add('KeyW')",
        ready: 'T>70', len: 260, track: `(()=>{const b=canvas.getBoundingClientRect(),k=b.width/800;return[b.left+game.ball.x*k,b.top+game.ball.y*k,31.5*k]})()`},
    hoops: {url: 'games/sunset_hoops.html', gl: 1, swap: [['    function hit() {', "    window.__shoot=()=>{body=Hoops.launch(spot,-spot.x,spot.center,0);ball=[body.x,body.y,body.z];shotRound=spot.round;phase='flight';netAt=-10;carry=0;last=performance.now();shots++;hud()};window.__phase=()=>phase;\n    function hit() {"]],
        bot: 'if(T===20)__shoot()', ready: 'T>14', len: 130,
        track: "(()=>{const u=__uni,d=u.ball.map((v,i)=>v-u.eye[i]),t=(a)=>a[0]*d[0]+a[1]*d[1]+a[2]*d[2],z=t(u.forward);return[innerWidth/2*(1+t(u.right)*u.lens[0]/z),innerHeight/2*(1-t(u.up)*u.lens[1]/z),Hoops.R*u.lens[1]/z*innerHeight/2]})()"},
    redshift: {url: 'games/redshift.html', gl: 1, swap: [['function suspend(){', 'window.__r={get s(){return state}};function suspend(){']],
        start: async p => { await p.click('main button'); }, bot: 'const s=__r.s;if(s.gates[s.index]){const d=s.gates[s.index][0]-s.target;s.target+=Math.max(-.16,Math.min(.16,d))}', ready: 'T>330', len: 126,
        track: "(()=>{const u=__uni,m=u.view,d=u.ball.map((v,i)=>v-u.camera[i]),t=i=>m[i]*d[0]+m[i+1]*d[1]+m[i+2]*d[2],z=t(6),k=innerHeight/u.lens[0]/z;return[innerWidth/2+t(0)*k,innerHeight/2-t(3)*k,.6*k]})()"},
    suika: {url: 'games/suika.html', swap: [['window.__suika = {', 'window.__suika = {get L() {return L;}, ']], css: '#tag{display:none}',
        bot: `const st=__suika.st;if(T===1){const R=[15,20,26,32,39,47,56,66,77,89,102],put=(lv,x,y)=>st.bodies.push({id:st.nid++,lv,x,y,vx:0,vy:0,a:0,w:0,va:0,g:1,touched:true});
            put(8,78,520);put(7,226,532);put(6,342,542);put(5,302,440);put(4,214,424);put(3,146,410);put(6,60,380);put(2,364,452);put(1,100,320);st.cur=3;st.top=8}
            if(T===100){st.cur=3;__suika.drop(150);window.fr=st.bodies.at(-1).id}
            if(window.fr!=null){const b=st.bodies.find(b=>b.id===fr);if(b)window.at=b;else{const n=st.bodies.filter(b=>Math.hypot(b.x-at.x,b.y-at.y)<150).sort((a,b)=>b.id-a.id)[0];if(n){window.fr=n.id;window.at=n}}}`,
        ready: 'T>101', len: 170, track: '(()=>{const R=[15,20,26,32,39,47,56,66,77,89,102],L=__suika.L,b=window.at;return[L.ox+b.x*L.s,L.oy+b.y*L.s,R[b.lv]*L.s]})()'},
    bubbles: {url: 'games/bubble_shooter.html', swap: [['  window.plink = {', '  window.plink = { get pos() { if (!shot) return null; const p = along(shot.ev.path, shot.d), q = p && [L.fx + p[0] * L.D, L.fy + p[1] * L.D]; return p ? [q[0], q[1], L.D / 2] : null; }, get from() { const l = launchPx(); return [l.x, l.y, L.D / 2]; },']],
        bot: 'if(T===20)plink.swap();if(T===60)plink.aim(plink.bestAngle().a);if(T===95)plink.fire();if(plink.pos)window.at=plink.pos', ready: 'T>90', len: 80, track: 'plink.pos||window.at||plink.from'},
    void: {url: 'games/void.html', start: async p => { await p.click('#playhole'); await p.waitForTimeout(600); },
        bot: "if(!window.__bot){let tgt=null,rt=0;const S=__void.S;window.__bot=dt=>{const run=S.run;if(!run||run.over)return;const V=__void.VOID,H=run.hole,R=H.R;rt-=dt;if(!tgt||run.eaten.has(tgt.id)||rt<=0){const r=R*5,c=V.query(run.seed,H.x-r,H.x+r,H.y-r,H.y+r,R*.1,R*.8,run.eaten,[]);let best=-1;tgt=null;for(const o of c){if(V.presence(o.r,R,o.u)<.5)continue;const d=Math.hypot(o.x-H.x,o.y-H.y),sc=(o.r*o.r+.05*R*R)/((d+R)**2);if(sc>best){best=sc;tgt=o}}rt=.45}if(tgt){const dx=tgt.x-H.x,dy=tgt.y-H.y,d=Math.hypot(dx,dy)||1;S.input.drive={x:dx/d*.9,y:dy/d*.9}}}}__bot(1/60)",
        ready: 'T>1500', len: 130, track: '(()=>{const v=__void.view(),h=__void.S.run.hole;return[(h.x-v.x0)*v.ppm,(h.y-v.y0)*v.ppm,h.R*v.ppm]})()'},
    wheel: {url: 'tools/decision_wheel.html', bot: "if(T===3)document.querySelector('#spinBtn').click()", ready: 'T>4', len: 110,
        track: "(()=>{const b=document.querySelector('#wheel').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2,b.width*.115]})()"},
};
