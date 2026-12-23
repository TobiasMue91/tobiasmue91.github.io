// What is filmed: real pages, used by a small hand. One entry per picture in plan.json.
//
// url, hash  the page                     zoom   as in a browser: 1.5 shows a page 1280 wide on the 1920 of the film
// store      its localStorage             swap   text replaced in the page as it is served, to reach into closures
// start      real time, before the shot   wait   true when filming may begin (bot runs with n = -9999 until then)
// warm       frames run through unseen    len    frames filmed, 60 a second
// act(n, m)  in Node before frame n: m.go, m.click, m.type are the mouse and the keys
// bot        in the page before frame n   from   where the pointer comes in
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import dot from '../dot/shots.mjs';

const holiday = () => ({name: 'holiday.png', mimeType: 'image/png', buffer: readFileSync(fileURLToPath(new URL('holiday.png', import.meta.url)))});
const nomusic = p => p.evaluate(() => { BBUI.S.ui.vol = {master: .9, sfx: 1, music: 0}; });
// a game the other trailer already knows how to play, for the fast part of the night
const again = (name, len, more = {}) => { const s = dot[name]; return {url: s.url, swap: s.swap, css: s.css, start: s.start, len, zoom: 1, ptr: false, wait: `(${s.ready || 'true'})&&T>1`, bot: `T++;${s.bot || ''}`, ...more}; };
// or one that is only looked at
const look = (url, more = {}) => ({url, len: 24, warm: 30, zoom: 1.5, ptr: false, ...more});

const LIVE = 1750, HAND = readFileSync(fileURLToPath(new URL('hand.js', import.meta.url)), 'utf8');

// a box of Contents May Vary, so many minutes into the game of its own bot
const box = (world, at, more = {}) => ({url: 'games/contents_may_vary.html', hash: `?world=${world}&seed=1&at=${at}`, inner: 1, half: 1, settle: 15000, len: 44, warm: 4, zoom: 1.5, ptr: false, ...more});

export default {
    // 21:04
    file: {url: 'tools/everything_converter.html', zoom: 1.75, len: 404, from: [1000, 60],
        start: async p => { },
        act: async (n, m) => {
            await m.go(n, 20, 75, [548, 235]);
            if (n === 84) { await m.page.setInputFiles('#fileInput', holiday()); await m.page.waitForTimeout(500); }
            if (n > 86 && n <= 120) await m.js(k => scrollTo({top: 150 + 420 * k * k * (3 - 2 * k), behavior: 'instant'}), (n - 86) / 34);
            if (n === 121) m.to = await m.mid('#convertBtn');
            if (n >= 121) await m.go(n, 121, 158, m.to);
            await m.click(n, 166);
            if (n > 172 && n < 215) await m.page.waitForTimeout(12);
            if (n > 215 && n <= 240) await m.js(k => scrollTo({top: 570 + 110 * k * k * (3 - 2 * k), behavior: 'instant'}), (n - 215) / 25);
            await m.go(n, 262, 330, [186, -44]);
        }},
    home: {url: 'index.html', len: 204, from: [186, 20], start: async p => { await p.evaluate(async () => { document.documentElement.style.scrollBehavior = 'auto'; for (let y = 0; y < 6000; y += 400) { scrollTo(0, y); await new Promise(r => setTimeout(r, 90)); } scrollTo(0, 0); }); await p.waitForTimeout(400); },
        act: async (n, m) => { await m.go(n, 4, 50, [820, 380]); if (n > 50) await m.js(k => scrollTo(0, 3400 * k * k * (3 - 2 * k)), Math.min(1, (n - 50) / 150)); }},
    sun: {url: 'tools/window_sunlight_calculator.html', zoom: 1.5, hash: '#at=51.507,-0.128&n=London&tz=Europe/London&f=225&d=2026-12-22&t=450', len: 204, from: [820, 300],
        act: async (n, m) => {
            if (n === 0) m.to = await m.mid('#dirs button:nth-child(4)');
            await m.go(n, 6, 40, m.to); await m.click(n, 48);
            if (n === 70) { const r = await m.page.locator('#t').boundingBox(), v = await m.js(() => [+t.min, +t.max, +t.value]); m.r = r; m.x = q => r.x + 8 + (r.width - 16) * (q - v[0]) / (v[1] - v[0]); m.v = v; m.to = [m.x(v[2]), r.y + r.height / 2]; }
            if (n >= 70) await m.go(n, 70, 96, m.to);
            if (n === 102) await m.down();
            if (n > 102 && n < 180) { const k = (n - 102) / 78; await m.move(m.x(m.v[2] + (850 - m.v[2]) * k * k * (3 - 2 * k)), m.to[1]); }
            if (n === 182) await m.up();
        }},
    translate: {url: 'tools/gptranslator.html', zoom: 1.75, len: 204, from: [300, 500], store: {},
        act: async (n, m) => {
            if (n === 0) { await m.move(300, 200); await m.page.click('#text'); await m.page.keyboard.press('Control+a'); }
            await m.type(n, 6, 'I will go to bed after this one.', 1); if (n > 36) await m.page.waitForTimeout(8);
            await m.go(n, 45, 95, [700, 330]);
        }},
    argue: {url: 'tools/argumentator/argumentator.html', zoom: 1.5, len: 204, from: [640, 560],
        start: async p => { for (const c of await p.locator('.chip.sel').all()) await c.click(); await p.locator('.chip').filter({hasText: /Scientific/}).click(); await p.locator('#numArgs-forge').fill('1'); await p.locator('#topic').focus(); await p.evaluate(() => scrollTo(0, 270)); },
        act: async (n, m) => {
            await m.type(n, 2, 'One more game before bed is good for you', 1);
            if (n > 30 && n <= 54) await m.js(k => scrollTo(0, 270 + 460 * k), (n - 30) / 24);
            if (n === 55) m.to = await m.mid('button.press');
            if (n >= 55) await m.go(n, 55, 72, m.to); await m.click(n, 76);
            if (n === 84) await m.js(() => scrollTo(0, 0)); if (n > 80 && n < 130) await m.page.waitForTimeout(40);
            if (n > 82) await m.js(() => { if (document.querySelector('.broadside')) scrollTo(0, 215); });
        }},
    bubbles: {url: 'games/bubble_break.html', len: 204, zoom: 1.5, from: [500, 330], start: nomusic,
        act: async (n, m) => {
            if (n === 0) { await m.js(() => { BBUI.startRun(); }); }
            // one bubble on every half beat
            const k = Math.floor((n - 2) / 12.5), at = Math.round(2 + k * 12.5);
            if (n === 1) m.spots = await m.js(() => { const v = BBUI.view, s = v.s; return [...Array(16)].map((_, i) => [v.ox + (2.5 + i % 8 + (i > 7 ? 0 : .5)) * s, v.oy + (.5 + (i > 7 ? 2 : 1) * .866) * s]); });
            if (n >= 2 && k < 16) { const q = m.spots[k < 8 ? k : 23 - k] || m.spots[15]; if (n === at) { await m.move(q[0], q[1]); await m.down(); } else if (n === at + 5) await m.up(); }
        }},
    bubbles2: {url: 'games/bubble_break.html', len: 204, zoom: 1.5, from: [300, 200], start: nomusic, warm: 40,
        act: async (n, m) => {
            if (n === -40) await m.js(() => { const S = BBUI.S; S.unlocked = 1; S.stage = 1; for (const [k, v] of Object.entries({break: 1, cup: 5, thumb: 4, premium: 6, strength: 6, delivery: 3, bang: 3, wave: 4, stamina: 3, iron: 1, gold: 3, static: 3})) S.lv[k] = v; S.ui.stageSeen = 4; BBUI.startRun(); });
            if (n === 0) { await m.move(180, 170); await m.down(); }
            if (n > 0 && n < 190) { const k = n / 190 * 4, r = Math.floor(k), f = k - r, e = f * f * (3 - 2 * f); await m.move(180 + 920 * (r % 2 ? 1 - e : e), 170 + 110 * (r + (f > .85 ? (f - .85) / .15 : 0))); }
            if (n === 190) await m.up();
        }},
    dig: {url: 'games/push_mine.html', len: 190, warm: 185, zoom: 1.5, from: [760, 470], start: async p => { await p.evaluate(() => { const s = PM.save(); s.depth = 37; s.dmg = 4; s.pick = 3; s.mode = 'tap'; PM.start('tap'); }); },
        // up, and the pick comes down, on every beat of 78 a minute
        act: async (n, m) => { const k = Math.round((((n + 2000 * 46.154) % 46.154) + 46.154) % 46.154); if (k === 8) await m.down(); if (k === 42) await m.up(); }},
    curl: {url: 'games/curling.html', len: 190, zoom: 1.25, ptr: false, start: async p => { await p.evaluate(() => { wake(); bonspiel.go('match', 0); }); await p.waitForTimeout(3000); }, wait: 'window.go&&bonspiel.s.live&&bonspiel.s.live.y>9.5',
        bot: "const b=bonspiel.s;if(b.phase==='call'&&b.human&&!window.held){window.held=1;bonspiel.mark(.2,17.6);bonspiel.press()}if(b.phase==='hold'&&b.heldY>=17.5){bonspiel.letGo();window.go=1;bonspiel.sweepOn(true)}"},
    cat: {url: 'games/animals.html', len: 375, zoom: 1.5, from: [960, 400], start: async p => { const b = p.locator('button', {hasText: 'Mouse'}).first(); await b.click().catch(() => {}); },
        act: async (n, m) => {
            if (n === 0) m.to = await m.mid('button:has-text("Begin the hunt")');
            await m.go(n, 1, 22, m.to); await m.click(n, 26);
            if (n > 60) { const p = await m.js(() => { const p = __dusk.sim && __dusk.sim.prey; return p && [p.x, p.y, p.mode]; }); if (p && p[2] !== 'caught' && !m.got) { const k = n < 190 ? .012 : .07; await m.move(m.at.x + (p[0] - m.at.x) * k, m.at.y + (p[1] - m.at.y) * k); if (n > 285 && Math.hypot(p[0] - m.at.x, p[1] - m.at.y) < 34) { m.got = n; await m.down(); } } if (m.got && n === m.got + 8) await m.up(); }
        }},
    // after midnight
    timber: {half: 1, url: 'games/timberbound.html', settle: 4000, zoom: 1, len: 80, warm: 8, ptr: false, swap: [['        function fellTree(tree){', '        window.__in=s=>eval(s);function fellTree(tree){']],
        start: async p => { await p.evaluate(() => __in("state.settings.music=false;ensureAudio();$('menu').classList.add('hidden');sessionStarted=true;locked=true;state.axe=4;player.pitch=.12")); },
        bot: "if(n===-8)__in(`{const d=t=>{const w=t.getWorldPosition(new THREE.Vector3());return w.distanceTo(player.pos)},a=t=>{const w=t.getWorldPosition(new THREE.Vector3()).sub(player.pos);return w.z>2&&Math.abs(w.x)<w.z*.9};window.__q=trees.filter(t=>treePresent(t)&&t.userData.biome===0&&!t.userData.legendary&&a(t)).sort((x,y)=>d(x)-d(y)).slice(0,14)}`);if(n>0&&n%6===0&&__q.length)__in('fellTree(__q.shift())')"},
    fugue: look('games/flappy_bird.html', {len: 42, warm: 90, zoom: 1.5, bot: "if(n===-90)document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));const f=window.__fugue,s=f&&(f.S||f.s||f.state);if(n%26===0)dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',bubbles:true}))"}),
    hoops: again('hoops', 42, {zoom: 1}), pinball: again('pinball', 42), suika: again('suika', 42), void: again('void', 42), redshift: again('redshift', 42, {half: 1}),
    q0: look('games/moorhuhn.html', {warm: 150, start: p => p.getByText('Start the hunt', {exact: false}).first().click()}), q1: look('tools/fractal_viewer_3d.html', {warm: 6, zoom: 1, half: 1}), q2: look('games/hummingbird.html'), q3: look('games/one_evening.html', {warm: 6, zoom: 1, half: 1}),
    q4: look('tools/ascii_camera.html'), q5: look('games/worms.html', {warm: 60, start: p => p.getByRole('button', {name: 'Play', exact: true}).first().click()}), q6: look('games/lanternwind.html'), q7: look('games/contents_may_vary.html'),
    q8: look('tools/handwriting_to_font.html'), q9: look('games/strata.html'), q10: look('games/downhill_dreamer.html', {warm: 110}), q11: look('games/watershed.html', {warm: 70, zoom: 1, half: 1}),
    q12: look('games/snake.html', {warm: 90}), q13: look('games/bottom_of_the_sea.html'), q14: look('tools/paste_table.html'), q15: look('games/8-ball.html', {warm: 110}),
    // 03:12
    // played from the start by hand.js, the far side first; from frame LIVE on it takes the side in view, and the last bubble
    // goes on the last bar of the music (frame 455). If the game changes: film.mjs --check planet prints the new frame
    planet: {url: 'games/bubble_break.html', len: 610, warm: LIVE - 135, zoom: 1.5, start: nomusic, from: [640, 340],
        act: async (n, m) => {
            const k = n + LIVE - 135;
            if (k === 0) { // its nodding goes by the clock: start that at nought
                await m.js(HAND);
                await m.js(() => { window.__keep = 2; BBUI.startFinale(); document.getElementById('hint').style.display = 'none'; const f = BBUI.finale, step = f.step; let t0; f.step = (dt, t) => step(dt, t - (t0 ??= t)); });
            }
            if (m.over) return;
            const [x, y, d] = await m.js(([k, live, zone, last]) => BBUI.finale.ended ? [0, 0, -1] : __hand(k, live, zone, live ? 11 : 14, last), [k, k >= LIVE, .22 * (LIVE / 60 + 3.2), LIVE + 319]);
            if (d < 0) { m.over = 1; await m.up(); console.log('planet: done at frame', n); return; }
            await m.move(x, y); if (d !== m.at.down) await (d ? m.down() : m.up());
        }},
    // 08:04
    dawn: {half: 1, url: 'tools/window_sunlight_calculator.html', zoom: 1.5, hash: '#at=51.507,-0.128&n=London&tz=Europe/London&f=135&d=2026-12-22&t=469', len: 204, ptr: false,
        bot: "if(n>=0){const e=document.getElementById('t'),k=Math.max(0,Math.min(1,(n/60-.35)/2.8333));e.value=469+31*k*k*(3-2*k);e.dispatchEvent(new Event('input',{bubbles:true}))}"},
    download: {url: 'tools/everything_converter.html', zoom: 1.75, len: 204, from: [140, -44],
        start: async p => { await p.setInputFiles('#fileInput', holiday()); await p.waitForTimeout(800); await p.click('#convertBtn'); await p.waitForTimeout(2000); await p.evaluate(() => scrollTo({top: 680, behavior: 'instant'})); },
        act: async (n, m) => { if (n === 40) m.to = await m.mid('#outputCards button:has-text("Download")'); if (n >= 40) await m.go(n, 40, 100, m.to); await m.click(n, 112); }},
    // the sounds of the mouse, the keys and the tabs are Bubble Break's, too: one a second
    kit: {url: 'games/bubble_break.html', len: 480, warm: 5, start: nomusic,
        bot: "if(n===-5)BBUI.startRun();if(n>=0&&n%60===0)[()=>BBUI.SND.pop(0,1.2),()=>BBUI.SND.pop(0,.7),()=>BBUI.SND.crinkle(1),()=>BBUI.SND.clink(),()=>BBUI.SND.glint(),()=>BBUI.SND.sheet(),()=>BBUI.SND.sticker(),()=>BBUI.SND.giant()][n/60]()"},
    end: {url: 'index.html', len: 210, zoom: 1.5, ptr: false},
    // reddit.json: one page as it was, by commit. The addresses in its history: util/trailer has more of them
    bo23: {url: 'games/breakout.html', rev: '9902f2ca4d44a23ca1e0cdb3cdc92409ecd999eb', zoom: 2.4, settle: 60, len: 210, from: [250, 330],
        act: async (n, m) => { const x = await m.js(() => ballLeft + 10 + 8); await m.move(m.at.x + (x + 22 * Math.sin(n / 19) - m.at.x) * .2, 318 + 4 * Math.sin(n / 13)); }},
    bo25: {url: 'games/breakout.html', rev: 'f89c14eb1e3f3ad05007bf4143dddd742f7918ba', zoom: 1.05, css: 'body{position:relative;top:-100px}', len: 210, warm: 150, from: [640, 560],
        start: async p => { await p.click('#start-btn'); await p.waitForTimeout(900); },
        act: async (n, m) => {
            const q = await m.js(() => { const r = elements.gameBoard.getBoundingClientRect(), b = [ball, ...state.balls].filter(b => b.launched !== false).sort((a, b) => b.y - a.y)[0] || ball; return [r.left + b.x, r.top + r.height * .86]; });
            await m.move(m.at.x + (q[0] + 30 * Math.sin(n / 17) - m.at.x) * .4, q[1]); if (n === -140) await m.js(() => launchBall());
        }},
    bo26: again('breakout', 210, {zoom: 1.2, warm: 900}),
    guests: box('guests', 20), starter: box('starter', 30), warren: box('warren', 30), panes: box('panes', 15), lawn: box('lawn', 31), offer: box('offer', 15),
};
