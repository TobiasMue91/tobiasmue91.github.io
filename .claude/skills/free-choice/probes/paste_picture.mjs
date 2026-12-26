// Pastes a picture into every tool that has a field for pictures and says which do something with it.
//   node .claude/skills/free-choice/probes/paste_picture.mjs [id ...]
// "Something" is a cancelled paste or a page that changed; a * marks a page that changes by itself, look at that one by hand.
import {each, pages} from './site.mjs';

const yes = [], no = [];
const sig = p => p.evaluate(() => {
    let h = document.body.innerText.length + ':' + document.querySelectorAll('*').length + ':' + document.body.innerText.slice(0, 3000);
    for (const c of document.querySelectorAll('canvas')) h += c.width + 'x' + c.height;
    for (const i of document.images) h += i.src.slice(0, 60);
    for (const e of document.querySelectorAll('[hidden],[style],[class]')) h += e.hidden + (e.getAttribute('style') || '').slice(0, 60) + e.className;
    return h;
});
await each(pages('tools', /type="file"[^>]*(image|png|jpe?g)|(image|png|jpe?g)[^>]*type="file"/), async (p, id) => {
    const a = await sig(p);
    await p.waitForTimeout(700);
    const before = await sig(p);
    const taken = await p.evaluate(async () => {
        const c = Object.assign(document.createElement('canvas'), {width: 320, height: 200}), g = c.getContext('2d');
        g.fillStyle = '#c33'; g.fillRect(0, 0, 320, 200);
        g.fillStyle = '#3c9'; g.fillRect(40, 30, 120, 90);
        const d = new DataTransfer();
        d.items.add(new File([await new Promise(r => c.toBlob(r))], 'image.png', {type: 'image/png'}));
        const e = new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true});
        document.body.dispatchEvent(e);
        return e.defaultPrevented;
    });
    await p.waitForTimeout(900);
    const after = await sig(p), restless = a !== before;
    (taken || (after !== before && !restless) ? yes : no).push(id + (restless ? '*' : ''));
});
console.log(`take it (${yes.length}): ${yes.join(' ')}\ndo not (${no.length}): ${no.join(' ')}`);
