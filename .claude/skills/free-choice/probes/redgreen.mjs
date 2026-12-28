// How far apart the colours of a game stay for somebody who cannot tell red from green (about 1 man in 12).
//
//   node redgreen.mjs '#d2202f' '#10a35a' ...     # every pair of these colours that comes too close
//   node redgreen.mjs --shots out/ rubiks_cube topple ...   # the first screen (and what follows a start button) as such an eye sees it
//
// The eye is Machado, Oliveira & Fernandes (2009) at full strength, the distance CIEDE2000; under about 12 two small things on a board
// are taken for each other, under 20 it takes a second look. Shading moves a colour by more than that: on anything lit in 3D, or where
// more than five colours are in play, only a shape or a letter helps. test/redgreen.mjs uses the functions below.
import {fileURLToPath} from 'node:url';

const EYES = {
    normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    protan: [.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998],
    deutan: [.367322, .860646, -.227968, .280085, .672501, .047413, -.011820, .042940, .968881],
};
const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
export const rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
export function lab(hex, eye = 'normal') {
    const c = rgb(hex).map(lin), m = EYES[eye], s = [0, 3, 6].map(i => Math.min(1, Math.max(0, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2])));
    const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
    const X = f((.4124564 * s[0] + .3575761 * s[1] + .1804375 * s[2]) / .95047), Y = f(.2126729 * s[0] + .7151522 * s[1] + .072175 * s[2]), Z = f((.0193339 * s[0] + .119192 * s[1] + .9503041 * s[2]) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
export function de2000([L1, a1, b1], [L2, a2, b2]) {
    const r = Math.PI / 180, C = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = .5 * (1 - Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)));
    a1 *= 1 + G; a2 *= 1 + G;
    const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), h = (a, b) => a || b ? (Math.atan2(b, a) / r + 360) % 360 : 0, h1 = h(a1, b1), h2 = h(a2, b2);
    let dh = C1 * C2 ? h2 - h1 : 0; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
    const dH = 2 * Math.sqrt(C1 * C2) * Math.sin(dh / 2 * r), Lm = (L1 + L2) / 2, Cm = (C1 + C2) / 2;
    let hm = h1 + h2; if (C1 * C2) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : (hm + (hm < 360 ? 360 : -360)) / 2;
    const T = 1 - .17 * Math.cos((hm - 30) * r) + .24 * Math.cos(2 * hm * r) + .32 * Math.cos((3 * hm + 6) * r) - .2 * Math.cos((4 * hm - 63) * r);
    const sl = (L2 - L1) / (1 + .015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2)), sc = (C2 - C1) / (1 + .045 * Cm), sh = dH / (1 + .015 * Cm * T);
    return Math.sqrt(sl * sl + sc * sc + sh * sh - 2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)) * Math.sin(60 * r * Math.exp(-(((hm - 275) / 25) ** 2))) * sc * sh);
}
// The pairs of a palette, closest first, as the worse of the two eyes sees them.
export function pairs(colours) {
    const out = [];
    for (let i = 0; i < colours.length; i++) for (let j = 0; j < i; j++) {
        const d = e => de2000(lab(colours[i], e), lab(colours[j], e)), p = d('protan'), u = d('deutan');
        out.push({a: colours[j], b: colours[i], i: j, j: i, worst: Math.min(p, u), protan: p, deutan: u, normal: d('normal')});
    }
    return out.sort((x, y) => x.worst - y.worst);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    if (args[0] === '--shots') {
        const {createRequire} = await import('node:module'), {mkdirSync} = await import('node:fs'), {join} = await import('node:path');
        const out = args[1]; mkdirSync(out, {recursive: true});
        process.argv = [...process.argv.slice(0, 2), ...args.slice(2)];
        const {pages, each} = await import('./site.mjs');
        await each(pages(), async (page, id) => {
            const start = page.locator('button:visible').filter({hasText: /^\W*(play|start|tap to|begin|level 1|new game|free play|today|daily|deal|go)/i}).first();
            if (await start.count()) { await start.click({timeout: 1000}).catch(() => {}); await page.waitForTimeout(1500); }
            const cdp = await page.context().newCDPSession(page);
            for (const type of ['none', 'deuteranopia', 'protanopia']) { await cdp.send('Emulation.setEmulatedVisionDeficiency', {type}); await page.screenshot({path: join(out, `${id}_${type}.png`), timeout: 8000}); }
        });
    } else for (const p of pairs(args)) console.log(`${p.a} ${p.b}  ${p.worst.toFixed(1).padStart(5)}  (protan ${p.protan.toFixed(1)}, deutan ${p.deutan.toFixed(1)}, others ${p.normal.toFixed(1)})${p.worst < 12 ? '  TOO CLOSE' : p.worst < 20 ? '  a second look' : ''}`);
}
