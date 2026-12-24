// What is filmed. url, hash, css, store: the page; rev: the page as it was at that commit; swap: text replaced as it is
// served, to reach into closures; start: real time, before the shot; wait: true when it may begin; warm: frames run
// through unseen; bot: in the page before frame n; zoom 1.5 shows a page 1280 wide on the 1920 of the film.
import dot from '../dot/shots.mjs';

// a game the trailer in util/dot already knows how to play
const again = (name, len, more = {}) => { const s = dot[name]; return {url: s.url, swap: s.swap, css: s.css, start: s.start, len, zoom: 1, wait: `(${s.ready || 'true'})&&T>1`, bot: `T++;${s.bot || ''}`, ...more}; };
// a box of Contents May Vary, at a named moment
const box = (world, scene, more = {}) => ({url: 'games/contents_may_vary.html', hash: `?world=${world}&seed=1&${scene}`, inner: 1, half: 2, settle: 15000, len: 64, warm: 4, ...more});

const KEY = (code, at) => `if(n===${at})dispatchEvent(new KeyboardEvent('keydown',{code:'${code}',key:'${code}',bubbles:true}))`;

const PLAY = name => async p => { await p.getByRole('button', {name}).first().click(); await p.waitForTimeout(500); };
// drags of the mouse: from frame n0, x0 y0 to x1 y1 in so many frames
const DRAG = list => async (n, p) => { for (const [n0, x0, y0, x1, y1, k] of list) { if (n === n0) { await p.mouse.move(x0, y0); await p.mouse.down(); } else if (n > n0 && n <= n0 + k) { const f = (n - n0) / k; await p.mouse.move(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f); if (n === n0 + k) await p.mouse.up(); } } };

export default {
    // the anthology: a snowball fight, a haunted house, a sourdough, a shop channel that cuts the moon
    cata: box('flurry', 'scene=cata'), ghost: box('guests', 'at=20'),
    starter: box('starter', 'at=30'), moon: box('warren', 'scene=crowd'),
    lantern: {url: 'games/lanternwind.html', settle: 5000, len: 54, warm: 100, dpr: 1, half: 3, css: '#hud,.hud{opacity:0!important}', start: p => p.evaluate(() => __lw.startGame()),
        bot: "if(n===-100){const b=__lw.beacons[0],q=b.pos||b;__lw.setMode('play');__lw.setTod(.42);__lw.teleport(q.x+130,q.y+34,q.z+130,Math.PI/4);__lw.ignite(0)}"},
    race: {url: 'games/blind_crest.html', len: 100, warm: 420, start: async p => { await p.waitForFunction(() => window.__bc && __bc.T); await p.evaluate(() => { window.__bcAuto = {o: __bc.BC.SKILLS[8]}; document.querySelector('#drive').click(); }); await p.waitForTimeout(500); }},
    fractal: {url: 'tools/fractal_viewer_3d.html', len: 60, warm: 6, half: 3, dpr: 1, settle: 3000, css: 'body>*:not(canvas):not(:has(canvas)){opacity:0!important}'},
    robot: {url: 'games/sprocket.html', len: 90, warm: 70, start: async p => { await p.getByRole('button', {name: /^play/i}).first().click(); await p.waitForTimeout(600); }, bot: KEY('ArrowRight', -70) + ";if(n%38===0)dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',bubbles:true}));if(n%38===20)dispatchEvent(new KeyboardEvent('keyup',{code:'Space',key:' ',bubbles:true}))"},
    runner: {url: 'games/void_runner.html', len: 90, warm: 160, bot: "if(n===-160||n%44===0)dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',bubbles:true}));if(n%44===14)dispatchEvent(new KeyboardEvent('keyup',{code:'Space',key:' ',bubbles:true}))"},
    smile: {url: 'games/emoji_horde_survival.html', len: 90, warm: 200, start: p => p.evaluate(() => __smile.start()), bot: "const r=__smile.run;if(n===-200)r.t=420;const h=r.hero||r.p||r.player;if(h&&h.hp!=null)h.hp=h.max||h.hp;const c=document.querySelector('.card');if(__smile.state!=='play'&&c)c.click()"},
    hoops: again('hoops', 90, {wait: 'T>40', half: 2}), ball: again('redshift', 90, {half: 2}),
    // half a beat each, so they only have to move
    menagerie: {url: 'games/menagerie.html', len: 60, warm: 200},
    worms: {url: 'games/worms.html', len: 90, warm: 260, start: PLAY(/^play/i), act: DRAG([[-200, 500, 250, 760, 200, 60]])},
    artillery: {url: 'games/artillery.html', len: 90, warm: 160, start: PLAY(/vs computer/i), act: DRAG([[-60, 180, 460, 60, 560, 30]])},
    moorhuhn: {url: 'games/moorhuhn.html', len: 60, warm: 80, start: PLAY(/^start/i), act: async (n, p) => { const x = 640 + 380 * Math.sin(n / 23), y = 330 + 110 * Math.cos(n / 17); await p.mouse.move(x, y); if (n % 32 === 8) await p.mouse.click(x, y); }},
    cube: {url: 'games/rubiks_cube.html', len: 60, warm: 40, start: PLAY(/^play/i), act: DRAG([[-20, 610, 300, 700, 270, 14], [2, 600, 420, 690, 390, 14], [24, 650, 300, 640, 420, 14], [44, 600, 360, 700, 330, 14]])},
    procession: {url: 'games/procession.html', len: 90, warm: 160, start: PLAY(/^start/i), act: async (n, p) => { if (n === -40) await p.mouse.click(740, 640); if (n === 20) await p.mouse.click(620, 640); }},
    peggle: {url: 'games/peggle.html', rev: '71c004d0fd7011e4badb0f8451267e9451480ce2', len: 90, warm: 160, start: PLAY(/^play/i), act: async (n, p) => { if (n === -150) await p.mouse.move(560, 420); if (n === -110) await p.mouse.click(560, 420); }},
    stack: {url: 'games/stack_tower.html', len: 90, warm: 700, act: async (n, p) => { if (n % 50 === 0) await p.mouse.click(640, 400); }},
    qix: {url: 'games/qix.html', len: 60, warm: 120, start: PLAY(/^play/i)},
    bird: {url: 'games/downhill_dreamer.html', len: 90, warm: 300, start: PLAY(/flight/i), bot: "const q=(n+300)%70;if(q===0)dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',bubbles:true}));if(q===34)dispatchEvent(new KeyboardEvent('keyup',{code:'Space',key:' ',bubbles:true}))"},
    // one page as it was
    bo23: {url: 'games/breakout.html', rev: '9902f2ca4d44a23ca1e0cdb3cdc92409ecd999eb', zoom: 3, settle: 60, len: 110, act: async (n, p) => { const x = await p.evaluate(() => ballLeft + 18); await p.mouse.move(x + 20 * Math.sin(n / 19), 318); }},
    bo25: {url: 'games/breakout.html', rev: 'f89c14eb1e3f3ad05007bf4143dddd742f7918ba', zoom: 1.45, css: 'body{position:relative;top:0}', len: 60, warm: 150, start: async p => { await p.click('#start-btn'); await p.waitForTimeout(900); },
        act: async (n, p) => { if (n === -140) await p.evaluate(() => launchBall()); const [x, y] = await p.evaluate(() => { const r = elements.gameBoard.getBoundingClientRect(); return [r.left + ball.x, r.top + r.height * .8]; }); await p.mouse.move(x + 24 * Math.sin(n / 17), y); }},
    bo26: again('breakout', 60, {zoom: 1.5, warm: 900}),
    editor: {url: 'tools/online_video_editor.html', len: 60, warm: 20, start: async p => { await p.evaluate(() => document.getElementById('sample').click()); await p.waitForTimeout(9000); }, act: async (n, p) => { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(120); }},
    pool: again('pool', 60), void: {...again('void', 60), wait: 'T>1500'}, blobby: again('blobby', 90), curling: again('curling', 60), holes: again('nine_holes', 90), bubbles: again('bubbles', 90), pinball: again('pinball', 60),
    liquid: {url: 'games/liquid_war.html', len: 60, warm: 300, start: async p => { await p.getByRole('button', {name: /^play/i}).first().click(); }, bot: "if(n%20===0){const c=document.querySelector('canvas');for(const t of ['pointermove','pointerdown'])c.dispatchEvent(new PointerEvent(t,{bubbles:true,clientX:760+90*Math.sin(n/60),clientY:360+120*Math.cos(n/45),pointerId:1,pointerType:'mouse'}))}"},
    glow: {url: 'games/chain_reaction.html', len: 90, warm: 160, start: async p => { await p.getByText('Free dive').click(); await p.waitForTimeout(500); }, act: async (n, p) => { if (n === -60) await p.mouse.click(640, 360); }},
    missile: {url: 'games/missile_command.html', len: 90, warm: 500, start: async p => { await p.mouse.click(640, 300); await p.waitForTimeout(300); }, act: async (n, p) => { if (n % 24 === 0) await p.mouse.click(200 + (n + 500) * 7 % 880, 200 + (n + 500) * 3 % 160); }},
    miner: {url: 'games/deep_miner.html', len: 60, warm: 240, start: async p => { await p.getByRole('button', {name: /^dig/i}).first().click(); await p.waitForTimeout(500); }, bot: KEY('ArrowDown', -240)},
};
