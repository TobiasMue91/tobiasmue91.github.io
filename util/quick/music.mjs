// Step 2: the music is Bubble Break's own (games/bubble_break.html makes it up bar by bar); this lets the page play the
// workplaces named in plan.json, one entry of `music` after the other, and keeps the sound -> build/music.wav, build/bars.json
import {readFileSync, mkdirSync, writeFileSync} from 'fs';
import {join} from 'path';
import {REPO, playwright} from '../dot/film.mjs';
import {BUILD, MS, PLAN, open, wav} from './film.mjs';

const plan = JSON.parse(readFileSync(join(REPO, 'util/quick', PLAN + '.json')));
const browser = await playwright().chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']});
mkdirSync(BUILD, {recursive: true});
await Promise.all(plan.music.map(async ({name, bars}, i) => {
    const page = await open(browser, 'music', {url: 'games/bubble_break.html', swap: [['  function scheduleBar(t0){\n', '  window.__M = () => MUSIC; function scheduleBar(t0){\n    { const b = window.__bars[window.__bar++]; if(!b) return t0 + 1e6; [want, wantCalm] = [b[0], !b[1]]; window.__at.push(+t0.toFixed(4)); }\n']]});
    const secs = 4.2 * bars.length;
    const [snd, peak, , at] = await page.evaluate(async ([bars, n, ms, seed]) => {
        window.__bars = bars; window.__bar = 0; window.__at = [];
        // the same tune every time, and another one per part
        for (let k = 0; k < seed * 97; k++) Math.random();
        __hold(); BBUI.S.ui.sound = false; BBUI.S.ui.vol = {master: 1, music: 1, sfx: 1};
        document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerdown', {clientX: 5, clientY: 5}));
        document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerup', {clientX: 5, clientY: 5}));
        for (let k = 0; k < n; k++) await __frame(ms);
        const s = await __sound(0, n, ms); return [...s, window.__at];
    }, [bars, Math.round(secs * 60), MS, i + 1]);
    writeFileSync(join(BUILD, name + '.wav'), wav(snd)); writeFileSync(join(BUILD, name + '.json'), JSON.stringify(at));
    console.log(name, 'peak', peak.toFixed(2), 'bars at', at.join(' '));
}));
await browser.close();
