// On which pages does the visitor not get down the page, because a picture or a board under the mouse takes the wheel, or one under the thumb takes the swipe?
//   node .claude/skills/free-choice/probes/stuck_scroll.mjs [--tools] [--touch] [id ...]          a minute or two a kind, run one at a time; mouse wheel at 1280 x 800, or with --touch a swipe at 390 x 664
// Tries a grid of nine points on the first screen of every page that is taller than the window. A map or a drawing board may well take them: then ask
// whether it leaves enough room beside it. "all" means that no point let the page move.
import {pages, each} from './site.mjs';

const touch = process.argv.includes('--touch'), out = [];
const as = touch ? {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true} : {viewport: {width: 1280, height: 800}};
await each(pages(), async (page, id) => {
    const size = await page.evaluate(() => [innerWidth, innerHeight, document.scrollingElement.scrollHeight - innerHeight]);
    if (size[2] < 60) return;
    const cdp = await page.context().newCDPSession(page), stuck = [];
    for (const fy of [.3, .5, .75]) for (const fx of [.2, .5, .8]) {
        await page.evaluate(() => scrollTo({top: 0, behavior: 'instant'}));
        const x = size[0] * fx, y = size[1] * fy;
        if (touch) {
            await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
            for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y - i * 25}]});
            await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        } else { await page.mouse.move(x, y); await page.mouse.wheel(0, 200); }
        const moved = await page.evaluate(async () => { for (let i = 0; i < 12 && scrollY < 2; i++) await new Promise(r => setTimeout(r, 10)); return scrollY > 1; });
        if (!moved) stuck.push(`${Math.round(fx * 100)}/${Math.round(fy * 100)} ${await page.evaluate(([a, b]) => { const e = document.elementFromPoint(a, b); return e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') : '-'; }, [x, y])}`);
    }
    if (stuck.length) out.push([stuck.length, id, size[2], stuck]);
}, as);
out.sort((a, b) => b[0] - a[0]);
for (const [n, id, more, stuck] of out) console.log(`${n === 9 ? 'all' : n + '/9'} ${id} (${more} px below) ${[...new Set(stuck.map(s => s.split(' ')[1]))].join(', ')}`);
