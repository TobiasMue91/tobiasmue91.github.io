#!/usr/bin/env node
// Test suite for tools/css_keyframe_editor.html (CSS Keyframe Editor & Animation Generator).
//
// What the page promises: the code it gives draws the animation on screen and nothing else (the page before painted every
// element #7c8cff), pasted CSS keeps its meaning to the last unit, and a change touches only the part that was changed.
//
//   node test/css_keyframes.mjs                  # everything, about 15 seconds
//   node test/css_keyframes.mjs read write       # named suites only
//   node test/css_keyframes.mjs same --css=animate.css --css=magic.css    # judge other files, too: every @keyframes rule in them
//
// Suites: read, timing, write, values, steps, export, links, presets (the DOM-free <script id="core">, plain Node), and in
// Playwright's Chromium: same (Chromium draws what was pasted and what the page wrote, at nine moments, and both must agree;
// so must the JavaScript export), page (what a visitor does: presets, code, sliders, timeline, undo, copy, paste, links, phone).
// On 2026-12-27 all 172 animations of Animate.css 4.1.1, Magic 1.4.8 and CSShake 1.7.0 passed `same`; they are not kept here.

import {readFileSync, existsSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PATH = 'tools/css_keyframe_editor.html';
const args = process.argv.slice(2), picked = args.filter(a => !a.startsWith('--')), on = s => !picked.length || picked.includes(s);
let passes = 0, failures = 0;
const check = (ok, what, detail = '') => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}\n          want ${JSON.stringify(want)}`);
const throws = (f, re, what) => { try { f(); check(false, what, 'did not throw'); } catch (e) { check(re.test(e.message), what, e.message); } };

const html = readFileSync(join(ROOT, PATH), 'utf8'), core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const box = vm.createContext({btoa, atob, escape, unescape}); vm.runInContext(core + '\nthis.KF = KF;', box);
const KF = box.KF, stops = d => d.stops.map(s => [s.p, Object.fromEntries(s.d), s.e]);

const SHEET = `/* buttons { */
.btn {
  color: red; /* keep; me } */
  -webkit-animation: go 2s;
  animation: go var(--d, 300ms) ease-in-out .2s infinite alternate, other 3s;
}
:root { --d: 1.5s }

@-webkit-keyframes go { from { left: 0 } to { left: 9px } }

@keyframes go {
  from { transform: translate(-100%, 0) rotate(1turn); }
  to { transform: none }
}
.z { content: "}"; x: y }
`;

if (on('read')) {
    let d = KF.read(SHEET);
    eq([d.name, d.selector, d.names], ['go', '.btn', ['go']], 'finds the animation and the rule that runs it');
    eq(stops(d), [[0, {transform: 'translate(-100%, 0) rotate(1turn)'}, ''], [100, {transform: 'none'}, '']], 'units stay as they are, the plain rule wins over the -webkit- one');
    d = KF.read('@keyframes a{0%,50%{opacity:0;animation-timing-function:steps(4,end)}50%{opacity:1}100.5%{opacity:1}TO{opacity:.5}}');
    eq(stops(d), [[0, {opacity: '0'}, 'steps(4,end)'], [50, {opacity: '1'}, ''], [100, {opacity: '.5'}, '']], 'later blocks win, to in capitals, steps outside of 0 to 100 skipped as browsers do');
    check(d.notes.some(n => /100\.5%/.test(n.text)), 'and says so');
    d = KF.read('@keyframes a{from,to{animation-timing-function:ease-in}0%{opacity:0}100%{opacity:1}}');
    eq(d.stops[0].e, '', 'a timing function in a block without values does not count, as in browsers'); check(d.notes[0].mild, 'and it says so');
    d = KF.read('@keyframes a{0%{-webkit-transform:scale(2);transform:scale(3);-webkit-filter:blur(1px)}}');
    eq(stops(d), [[0, {transform: 'scale(3)', filter: 'blur(1px)'}, '']], 'old prefixes');
    d = KF.read('@media screen{@supports (display:grid){@keyframes a{0%{background:url("data:image/svg+xml;utf8,<svg>{;}</svg>") 0 0;--x:{a:b}}}}}');
    eq(d.stops[0].d[0], ['background', 'url("data:image/svg+xml;utf8,<svg>{;}</svg>") 0 0'], 'braces and semicolons in strings, rules in rules');
    eq(KF.read('<style>\n@keyframes a{0%{opacity:0}}</style><p>b { c }</p>').stops.length, 1, 'a piece of HTML with a style in it');
    eq(KF.read('0% { opacity: 0 }\n100% { opacity: 1 }').stops.length, 2, 'steps without the @keyframes around them');
    eq(KF.read('@keyframes "my one"{0%{opacity:0}}').name, 'my one', 'a name in quotes');
    d = KF.read('@keyframes a{0%{opacity 1;left:0!important}x{y:z}}');
    check(['colon is missing', '!important', '"x" is not a step'].every(t => d.notes.some(n => n.text.includes(t))), 'names every mistake', JSON.stringify(d.notes));
    d = KF.read('@keyframes a {\n  0% { opacity: 0;\n  50% { opacity: 1; }\n}\n.x { animation: a 1s }'); check(d.notes.length === 1 && /step 0% is never closed/.test(d.notes[0].text), 'a missing brace is blamed once, where it is missing', JSON.stringify(d.notes));
    throws(() => KF.read('  '), /Nothing here/, 'empty'); throws(() => KF.read('a{b:c}'), /no @keyframes/, 'no animation'); throws(() => KF.read('@keyframes a'), /no \{ \}/, 'half typed');
    const big = Array.from({length: 4000}, (_, i) => `@keyframes k${i}{0%{opacity:0}50%{transform:translate(1px,2px)}100%{opacity:1}} .c${i}{animation:k${i} 1s}`).join('\n'), t = Date.now();
    KF.read(big, 'k3999'); check(Date.now() - t < 2000, `${big.length >> 10} KB in under two seconds`, `${Date.now() - t} ms`);
    for (const s of ['{', '}', '}}}{{{', '"', "'", '/*', '@keyframes{', '@keyframes a{0%{', '@keyframes a{0%{b:url(', '\\', '@keyframes a{%{}}', '<style>', '\u0000{'])
        try { KF.read(s); } catch (e) { check(/^(Nothing|There is|The @key)/.test(e.message), `survives ${JSON.stringify(s)}`, e.message); }
}

if (on('timing')) {
    const now = s => { const d = KF.read(`@keyframes a{0%{opacity:0}}.x{${s}}`); return [d.now.dur, d.now.ease, d.now.delay, d.now.iter, d.now.dir, d.now.fill].join('|'); };
    eq(now('animation: 2s linear 1s 3 reverse both a'), '2s|linear|1s|3|reverse|both', 'shorthand in any order');
    eq(now('animation: b 9s, a 300ms cubic-bezier(.1, .2, .3, 1) infinite'), '300ms|cubic-bezier(.1, .2, .3, 1)||infinite||', 'the right one of two');
    eq(now('animation-name: b, a; animation-duration: 1s, 2s; animation-delay: 4s'), '2s||4s|||', 'long form, lists that repeat');
    eq(now('animation-duration: 9s; animation: a 1s'), '1s|||||', 'the shorthand resets what stands before it');
    eq(now('animation: a 1s; animation-delay: -.5s'), '1s||-.5s|||', 'and is overruled by what follows');
    eq(now('--t: 4s; animation: a var(--t) var(--e, ease-in)'), '4s|ease-in||||', 'custom properties, with a fallback');
    eq(now('animation: a var(--nowhere)'), '|||||', 'one from another file is left open');
    const w = (css, patch) => KF.writeTiming(css, 'a', patch).match(/\{([^{}]*)\}\s*$/)[1].trim();
    eq(w('@keyframes a{}.x{animation:a 1s}', {iter: 'infinite', delay: '.2s'}), 'animation: a 1s .2s infinite', 'writes a part');
    eq(w('@keyframes a{}.x{animation:b 9s, a 1s ease 2}', {dur: '3s', iter: '1'}), 'animation: b 9s, a 3s ease', 'leaves the other animation alone, and out what is the default anyway');
    eq(w('@keyframes a{}.x{\n  color: red;\n  animation-name: a;\n  animation-duration: 1s;\n  top: 0;\n}', {dur: '3s'}), 'color: red;\n  animation: a 3s;\n  top: 0;', 'long form becomes one line');
    eq(w('@keyframes a{}.x{animation:a var(--t)}', {dir: 'reverse'}), 'animation: a reverse var(--t)', 'a custom property stays one');
    check(/\.your-element \{\n  animation: a 1s;/.test(KF.writeTiming('@keyframes a{}', 'a', {})), 'a rule where none was');
    eq(KF.read('@keyframes a{0%{top:0}}.x{animation:a 1s}@media (prefers-reduced-motion:reduce){.x{animation:none}}').calm, true, 'sees the rule for less motion');
    const css = '@keyframes a {\n}\n\n.x {\n  animation: a 1s;\n}\n'; eq(KF.calm(KF.calm(css, true, '.x'), false), css, 'which goes as it came');
}

if (on('write')) {
    const d = KF.read(SHEET), out = KF.writeSteps(SHEET, KF.addStop(d, 50));
    check(out.startsWith(SHEET.slice(0, SHEET.indexOf('@keyframes'))) && out.endsWith(SHEET.slice(SHEET.indexOf('.z {'))), 'everything around the animation stays, comments too', out);
    check(d.notes.some(n => n.mild && /old @-webkit-keyframes copy/.test(n.text)), 'an old copy stays, and is named'); check(out.includes('50% {\n    transform: translate(-50%, 0px) rotate(0.5turn);\n    animation-timing-function: cubic-bezier'), 'the step is there', out);
    eq(KF.writeSteps(out, KF.read(out)), out, 'writing what was read changes nothing');
    const bell = '@keyframes a {\n  /* rest */ 0%, 60%, 100% { transform: rotate(0) }\n  30% { transform:rotate(.06turn); opacity .9 } /* right */\n}', b = KF.read(bell);
    eq(KF.writeSteps(bell, KF.set(b, 1, 'transform', 'rotate(.12turn)')), bell.replace('.06', '.12'), 'a new value changes that value and not a letter more');
    const all = KF.writeSteps(bell, KF.set(b, 0, 'transform', 'rotate(1deg)')); eq([KF.has(KF.read(all).stops[0], 'transform'), KF.has(KF.read(all).stops[2], 'transform'), /opacity \.9/.test(all)], ['rotate(1deg)', 'rotate(0)', true], 'a shared block is split, a faulty line stays where it was');
    const nested = '@media print {\n  @keyframes a {\n    0% { opacity: 0; }\n  }\n}\n'; eq(KF.writeSteps(nested, KF.read(nested)), nested, 'keeps its place in the line');
    eq(KF.rename(SHEET, 'go', 'slide').match(/slide/g).length, 4, 'a new name goes everywhere'); eq(KF.read(KF.rename(SHEET, 'go', 'slide')).names, ['slide'], 'and nothing of the old one is left');
    check(KF.rename('@keyframes a{}.x{animation:a 1s,ab 2s}.a{animation-name:"a"}', 'a', 'c') === '@keyframes c {}.x{animation:c 1s,ab 2s}.a{animation-name:c}'.replace('c {', 'c{'), 'only the name itself');
    eq(KF.steps({stops: [{p: 0, e: '', d: [['top', '0']]}, {p: 50, e: '', d: [['top', '1px']]}, {p: 100, e: '', d: [['top', '0']]}]}), '  0%, 100% { top: 0; }\n  50% { top: 1px; }', 'equal steps share a block');
}

if (on('values')) {
    const p = (prop, v) => KF.parts(prop, v).map(x => [x.label, x.text ? 'text' : x.color ? 'color' : x.num + x.unit].join(' ')).join(', ');
    eq(p('transform', 'perspective(400px) translate(-100%, 2rem) scale(1.5) rotate3d(1, 0, 0, 90deg)'), 'perspective 400px, translate x -100%, translate y 2rem, scale 1.5, rotate3d x 1, rotate3d y 0, rotate3d z 0, rotate3d angle 90deg', 'transform');
    eq(p('filter', 'blur(4px) drop-shadow(0 0 2px red) brightness(1.2)'), 'blur 4px, drop-shadow text, brightness 1.2', 'filter');
    eq(p('box-shadow', '0 0 0 10px rgb(0 0 0 / .5)'), 'box-shadow x 0px, box-shadow y 0px, box-shadow blur 0px, box-shadow spread 10px, box-shadow colour color', 'one shadow');
    eq(p('box-shadow', '0 0 1px red, 0 0 2px red'), 'box-shadow text', 'two are text'); eq(p('width', 'calc(100% - 2px)'), 'width text', 'so is what is calculated'); eq(p('opacity', '.5'), 'opacity 0.5', 'a number');
    const at = (css, prop, x) => KF.valueAt(KF.read(css), prop, x);
    eq(at('@keyframes a{0%{left:0}100%{left:10rem}}.x{animation:a 1s linear}', 'left', 25), '2.5rem', 'between two steps, a bare 0 takes the unit');
    eq(at('@keyframes a{0%{color:#000}100%{color:#fff}}.x{animation:a 1s linear}', 'color', 50), '#808080', 'colours');
    eq(at('@keyframes a{0%{transform:rotate(10deg)}100%{transform:scale(2)}}', 'transform', 50), 'rotate(10deg)', 'what does not blend stays what it was');
    eq(at('@keyframes a{50%{opacity:0}}.x{animation:a 1s linear}', 'opacity', 25), '0.5', 'from the look of the element itself');
    eq(at('@keyframes a{50%{transform:scale(2)}}.x{animation:a 1s linear}', 'transform', 75), 'scale(1.5)', 'transform, too');
    // Fixed points of the CSS easing functions: https://www.w3.org/TR/css-easing-2/ and values worked out with exact arithmetic.
    const e = (f, t) => +KF.easing(f)(t).toFixed(3);
    eq([e('linear', .3), e('ease', .5), e('ease-in', .5), e('ease-out', .5), e('ease-in-out', .5)], [.3, .802, .315, .685, .5], 'named curves');
    eq([e('steps(4, end)', .3), e('steps(4, start)', .3), e('steps(3, jump-none)', .5), e('steps(3, jump-both)', .5), e('step-start', 0), e('step-end', .99)], [.25, .5, .5, .5, 1, 0], 'steps');
    eq([e('linear(0, 0.8 50%, 1)', .25), e('linear(0, 1, 0)', .5), e('cubic-bezier(.34, 1.56, .64, 1)', .6) > 1], [.4, 1, true], 'linear() and overshoot');
}

if (on('steps')) {
    let d = KF.read('@keyframes a{0%{transform:rotate(9deg)}50%{opacity:.5}100%{transform:none}}');
    d = KF.addFunction(d, 0, 'transform', 'translateX');
    eq([KF.has(d.stops[0], 'transform'), KF.has(d.stops[1], 'transform'), KF.has(d.stops[2], 'transform')], ['translateX(0px) rotate(9deg)', null, 'none'], 'a new function goes first where moving belongs, and only where the property is');
    d = KF.addFunction(d, 1, 'transform', 'scale'); check(/^translateX\(0px\) rotate\([\d.]+deg\) scale\(1\)$/.test(KF.has(d.stops[1], 'transform')), 'a step without it gets what passed through', KF.has(d.stops[1], 'transform'));
    const m = '@keyframes a {\n  0%   { left: 0; top: 0 } \n  50%{left:9px; /* here */ top: 1px}\n  to { left: 0; top: 9px }\n}', moved = KF.writeSteps(m, KF.moveStop(KF.read(m), 1, 40));
    eq(moved, '@keyframes a {\n  0% { left: 0; top: 0 }\n  40% {left:9px; /* here */ top: 1px}\n  100% { left: 0; top: 9px }\n}', 'moving a step leaves the text of all steps');
    // A new step changes nothing: the curve before it is cut, and both halves together are the whole. Measured on a value from 0 to 1000.
    for (const e of ['ease', 'ease-in', 'ease-in-out', 'cubic-bezier(0.34, 1.56, 0.64, 1)', 'linear']) for (const p of [18, 50, 77]) {
        const a = KF.read(`@keyframes a{0%{left:0px}100%{left:1000px}}.x{animation:a 1s ${e}}`), b = KF.addStop(a, p); let far = 0; for (let x = 1; x < 100; x++) far = Math.max(far, Math.abs(parseFloat(KF.valueAt(a, 'left', x)) - parseFloat(KF.valueAt(b, 'left', x))));
        check(far < 4, `a new step at ${p}% leaves ${e} as it was`, `off by ${far} of 1000`);
    }
    eq(KF.has(KF.addStop(KF.read('@keyframes a{0%{left:0;top:0}50%{left:9px}100%{left:0;top:9px}}'), 70).stops[2], 'top'), null, 'what only passes through goes on passing');
    d = KF.dropFunction(d, 'transform', 'rotate'); eq(KF.has(d.stops[0], 'transform'), 'translateX(0px) scale(1)', 'and goes everywhere');
    d = KF.dropFunction(KF.dropFunction(d, 'transform', 'scale'), 'transform', 'translateX'); eq(KF.props(d), ['opacity'], 'the last one takes the property along');
    eq(KF.moveStop(d, 0, 50) === d, true, 'no step on top of another'); eq(KF.moveStop(d, 0, 70).stops.map(s => s.p), [50, 70, 100], 'past its neighbour');
}

if (on('export')) {
    const d = KF.read(".b:hover{animation:a 1.5s ease-in .1s infinite alternate}@keyframes a{0%{background-color:red;--x:1}40%{content:'\\''}100%{background-color:blue}}");
    const js = KF.script(d); let got; vm.runInNewContext(js, {getComputedStyle: () => ({content: 'normal'}), document: {querySelector: s => ({animate: (k, o) => { got = [s, k, {...o, iterations: String(o.iterations)}]; }})}});
    eq(got, ['.b', [{offset: 0, content: 'normal', backgroundColor: 'red', '--x': '1', easing: 'ease-in'}, {offset: .4, content: "'\\''", easing: 'ease-in'}, {offset: 1, backgroundColor: 'blue'}], {duration: 1500, delay: 100, iterations: 'Infinity', direction: 'alternate'}], 'JavaScript that runs and says the same');
    const fall = KF.PRESETS.find(p => p.label === 'Fall off'), shim = KF.PRESETS.find(p => p.label === 'Shimmer');
    check(/transformOrigin: 'top left'/.test(KF.script(KF.read(fall.css))) && /@utility shimmer-base \{\n  background: linear[\s\S]*background-size: 200% 100%/.test(KF.tailwind(KF.read(shim.css))), 'what the animation needs beside itself goes along');
    const tw = KF.tailwind(d); check(/@theme \{\n  --animate-a: a 1\.5s ease-in \.1s infinite alternate;/.test(tw) && KF.read(tw).stops.length === 3, 'Tailwind', tw);
}

if (on('links')) {
    eq(KF.unpack(KF.pack('ä "→" 🙂\n')), 'ä "→" 🙂\n', 'any letter survives a link');
    const D = {tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, skx: 0, sky: 0, op: 1, bg: '#7c8cff', fg: '#0b0d13', blur: 0, bright: 100, sat: 100, hue: 0, gray: 0, r: 16, e: 'ease'};
    const link = o => KF.pack(JSON.stringify(o));
    let d = KF.read(KF.old(link({v: 1, name: 'pulse', dur: 2, delay: 0, iter: 'infinite', dir: 'normal', fill: 'both', stops: [{...D, p: 0}, {...D, p: 50, sx: 1.35, sy: 1.35, rot: 180, op: .65, r: 60, bg: '#4ad3a6', e: 'ease-in-out'}, {...D, p: 100, rot: 360}]})));
    eq(stops(d)[1], [50, {transform: 'rotate(180deg) scale(1.35)', opacity: '0.65', 'background-color': '#4ad3a6', 'border-radius': '60px'}, 'ease-in-out'], 'a link of the page before');
    eq([d.now.dur, d.now.iter, d.now.fill], ['2s', 'infinite', 'both'], 'with its timing');
    d = KF.read(KF.old(link({name: 'f', stops: [{p: 0, op: 0}, {p: 100}]}))); eq(stops(d), [[0, {opacity: '0'}, ''], [100, {opacity: '1'}, '']], 'what nobody had touched stays out');
    for (const bad of ['', '%', 'e30', link({stops: []}), link({stops: [{p: 0, bg: 'red;}x{'}]}), link({stops: [{p: 0, tx: 'a'}]})]) { let ok = false; try { KF.old(bad); } catch (e) { ok = true; } check(ok, `refuses ${bad.slice(0, 20)}`); }
}

if (on('presets')) for (const p of KF.PRESETS) {
    const d = KF.read(p.css); check(!d.notes.length && d.selector === '.your-element' && KF.seconds(d.now.dur) > 0 && KF.writeSteps(p.css, d) === p.css, `${p.label}: clean, and stays as it is`, JSON.stringify(d.notes));
    check(KF.props(d).every(k => /^(transform|opacity|filter|box-shadow|background-position|clip-path)$/.test(k)), `${p.label}: animates what it says and paints nothing`, KF.props(d).join());
}

if (on('same') || on('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'text/plain'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go)); const url = `http://localhost:${server.address().port}/${PATH}`, browser = await chromium.launch();
    const jobs = [], thrown = [];
    const open = async (o = {}, hash = '') => {
        const c = await browser.newContext({viewport: {width: 1280, height: 720}, permissions: ['clipboard-read', 'clipboard-write'], ...o}); await c.route(u => u.hostname !== 'localhost' && /^http/.test(u.protocol), r => { thrown.push('asked for ' + r.request().url()); r.abort(); });
        const p = await c.newPage(); p.on('pageerror', e => thrown.push(e.message)); await p.goto(url + hash); await p.waitForTimeout(250); return p;
    };
    if (on('same')) jobs.push((async () => {
        const page = await open(), known = `
            @keyframes slideInLeft{from{transform:translate3d(-100%,0,0);visibility:visible}to{transform:translate3d(0,0,0)}}
            @keyframes spin{to{transform:rotate(1turn)}} @keyframes ping{75%,100%{transform:scale(2);opacity:0}} @keyframes half{50%{opacity:.5}}
            @keyframes bounce{0%,100%{transform:translateY(-25%);animation-timing-function:cubic-bezier(0.8,0,1,1)}50%{transform:none;animation-timing-function:cubic-bezier(0,0,0.2,1)}}
            @keyframes ring{0%{box-shadow:0 0 0 0 rgba(0,0,0,.7)}70%{box-shadow:0 0 0 10px rgba(0,0,0,0)}100%{box-shadow:0 0 0 0 rgba(0,0,0,0)}}
            @keyframes flip{from{transform:perspective(400px) rotate3d(1,0,0,90deg);opacity:0}40%{transform:perspective(400px) rotate3d(1,0,0,-20deg);animation-timing-function:ease-in}to{transform:perspective(400px)}}
            @keyframes grad{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}} @keyframes rem{from{transform:translateY(2rem)}to{transform:translateY(0)}}
            @keyframes see{from{background-color:rgba(255,0,0,.2)}to{background-color:transparent}} @keyframes round{from{transform:rotate(0deg) translateX(100px)}to{transform:rotate(360deg) translateX(100px)}}
            @keyframes lone{from,60%,to{animation-timing-function:cubic-bezier(0.215,0.61,0.355,1)}0%{opacity:0;transform:scale3d(.3,.3,.3)}60%{opacity:1;transform:scale3d(1.03,1.03,1.03)}to{transform:none}}
            @keyframes frames{0%{clip-path:inset(0 100% 0 0)}100%{clip-path:inset(0)}} @keyframes last{0%{opacity:0;opacity:.4}30%{-webkit-transform:skewX(20deg)}100%{width:50%}}`;
        for (const css of [known, KF.PRESETS.map(p => p.css).join('\n'), ...args.filter(a => a.startsWith('--css=')).map(a => readFileSync(a.slice(6), 'utf8'))]) {
            const res = await page.evaluate(text => {
                const f = document.createElement('iframe'); document.body.append(f); f.style.cssText = 'width:900px;height:600px'; const d = f.contentDocument;
                const PROPS = ['transform', 'opacity', 'backgroundColor', 'color', 'filter', 'borderRadius', 'transformOrigin', 'visibility', 'boxShadow', 'width', 'height', 'backgroundPosition', 'clipPath', 'perspective'];
                const T = [0, .1, .25, .4, .5, .62, .75, .9, .9999];
                const look = e => { const s = f.contentWindow.getComputedStyle(e); return PROPS.map(p => { let v = s[p]; if (p === 'transform') { let n = v === 'none' ? [1, 0, 0, 1, 0, 0] : v.match(/-?[\d.]+(e-?\d+)?/g).map(Number); if (v.startsWith('matrix3d')) n = n.slice(1); if (n.length === 6) n = [n[0], n[1], 0, 0, n[2], n[3], 0, 0, 0, 0, 1, 0, n[4], n[5], 0, 1]; return n.join(' '); } return v; }); };
                const page = (css, anim) => { d.body.innerHTML = `<style>${css}#x{width:200px;height:100px;background-color:#fff;color:#000;${anim}}</style><div id=x>Hi</div>`; return d.getElementById('x'); };
                const byCss = css => { const e = page(css.replace(/@keyframes\s+("[^"]*"|[\w-]+)/, '@keyframes zz'), 'animation:zz 1s ease paused both'); return T.map(t => { e.style.animationDelay = -t + 's'; return look(e); }); };
                const byScript = js => { const e = page('', ''); let k, o; e.animate = (x, y) => { k = x; o = y; }; new Function('document', 'getComputedStyle', js)({querySelector: () => e}, x => f.contentWindow.getComputedStyle(x)); delete e.animate; const a = e.animate(k, {...o, delay: 0, iterations: 1, direction: 'normal', fill: 'both', duration: 1000}); a.pause(); return T.map(t => { a.currentTime = t * 1000; return look(e); }); };
                const near = (a, b) => a === b || (() => { const re = /-?\d*\.?\d+(e-?\d+)?/g, x = a.match(re), y = b.match(re); return x && y && x.length === y.length && a.replace(re, '') === b.replace(re, '') && x.every((n, i) => Math.abs(n - y[i]) < Math.max(.02, Math.abs(n) * .001)); })();
                const diff = (A, B) => { for (let i = 0; i < A.length; i++) for (let j = 0; j < PROPS.length; j++) if (!near(A[i][j], B[i][j])) return `${PROPS[j]} at ${T[i]}: ${A[i][j]} became ${B[i][j]}`; return ''; };
                const sheet = KF.survey(text), out = [];
                for (const n of KF.names(text)) { const src = sheet.frames.filter(x => x.name === n && !x.prefix).pop(); if (!src) continue; const own = text.slice(src.start, src.end), doc = KF.read(own); doc.now = {ease: 'ease'}; const A = byCss(own); out.push([n, diff(A, byCss(KF.frames(doc))), diff(A, byScript(KF.script(doc, (p, v) => CSS.supports(p, v))))]); }
                f.remove(); return out;
            }, css);
            for (const [n, a, b] of res) { check(!a, `${n}: the CSS written draws what was pasted`, a); check(!b, `${n}: so does the JavaScript`, b); }
        }
        await page.context().close();
    })());
    if (on('page')) {
        const css = p => p.inputValue('#code'), stage = (p, f = 'transform') => p.evaluate(f => getComputedStyle(document.getElementById('stage').shadowRoot.querySelector('.live .it'))[f], f), marks = p => p.$$eval('#track button', b => b.map(x => x.textContent));
        const preset = (p, n) => p.click(`#presets button:has(span:text-is("${n}"))`), undo = p => p.locator('.undo:visible').first().click();
        const slide = (p, label, v) => p.evaluate(([l, v]) => { const e = document.querySelector(`#props input[type=range][aria-label="${l}"]`); e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); }, [label, v]);
        jobs.push((async () => {
            const p = await open(); check(/@keyframes drop-in/.test(await css(p)), 'arrives with an example'); const a = await stage(p); await p.waitForTimeout(200); check(a !== await stage(p), 'which moves');
            await preset(p, 'Fade in'); eq(await css(p), '.your-element {\n  animation: fade-in 0.6s ease-out both;\n}\n\n@keyframes fade-in {\n  0% { opacity: 0; }\n  100% { opacity: 1; }\n}\n', 'Fade in is a fade in and nothing else');
            await p.click('.copy >> visible=true'); eq(await p.evaluate(() => navigator.clipboard.readText()), await css(p), 'what is copied is what is shown');
            await p.click('[data-t=js]'); await p.click('.copy >> visible=true'); check(/^document\.querySelector/.test(await p.evaluate(() => navigator.clipboard.readText())), 'the open tab is what is copied'); await p.click('[data-t=css]');
            await preset(p, 'From left'); await p.click('#track button >> nth=0'); await slide(p, 'translateX', -50); check(/0% \{\n    transform: translateX\(-50%\);/.test(await css(p)), 'a slider keeps the unit', await css(p)); check((await p.getAttribute('#play', 'aria-label')) === 'Play', 'the pose stands still while it is changed');
            check(/^matrix\(1, 0, 0, 1, -\d/.test(await stage(p)), 'and shows', await stage(p));
            await p.fill('#v-transform-0', '3rem'); await p.keyboard.press('Enter'); check((await css(p)).includes('translateX(3rem)'), 'another unit by hand'); await p.fill('#v-transform-0', 'red'); await p.keyboard.press('Enter'); check((await css(p)).includes('translateX(3rem)') && /does not fit/.test(await p.textContent('.why')), 'nonsense is refused and explained');
            await undo(p); check((await css(p)).includes('3rem') && await p.inputValue('#v-transform-0') === '3rem', 'undo takes back only the refused value first'); await undo(p); check((await css(p)).includes('-50%'), 'undo'); await p.keyboard.press('Control+z'); check((await css(p)).includes('-100%'), 'undo by key'); await p.keyboard.press('Control+y'); check((await css(p)).includes('-50%'), 'redo by key');
            // What is typed belongs to the keyframe it was typed at, Enter or not; undo after a refused value takes only that back.
            await p.fill('#v-transform-0', '7%'); await p.click('#track button >> nth=1'); check(/0% \{\n    transform: translateX\(7%\)[\s\S]*100% \{\n    transform: translateX\(0\)/.test(await css(p)), 'a value left without Enter stays with its keyframe', await css(p));
            await p.click('#track button >> nth=0'); await p.fill('#v-transform-0', 'banana'); await p.click('#track button >> nth=1'); check(/does not fit/.test(await p.textContent('.why')), 'a wrong one is said before the next keyframe opens');
            await undo(p); check((await css(p)).includes('7%') && !(await p.locator('.why').count()) && await p.inputValue('#v-transform-0') === '7%', 'undo takes back the wrong value alone', await p.inputValue('#v-transform-0')); await undo(p); check((await css(p)).includes('-50%'), 'and then the one before');
            await p.click('#track button >> nth=0'); check(/Opacity is 0 here/.test(await p.textContent('#still')), 'an invisible pose is drawn all the same, and says so');
            await p.selectOption('#add', 'rotate'); check(/translateX\(-50%\) rotate\(0deg\)[\s\S]*translateX\(0\) rotate\(0deg\)/.test(await css(p)), 'a new function in every step', await css(p));
            await p.selectOption('#add', '=background-color'); check((await css(p)).match(/background-color/g).length === 1, 'a new property only where it was added');
            await p.fill('#dur', '1,5'); await p.keyboard.press('Enter'); check(/slide-in-left 1\.5s/.test(await css(p)), 'a decimal comma, seconds without saying so', await css(p)); await p.fill('#dur', 'x'); await p.keyboard.press('Enter'); check(await p.$eval('#dur', e => e.classList.contains('bad')), 'no time');
            await p.fill('#name', 'come in'); await p.keyboard.press('Enter'); check(/animation: come-in [\s\S]*@keyframes come-in \{/.test(await css(p)), 'a new name in both places'); await p.check('#calm'); check(/prefers-reduced-motion/.test(await css(p)), 'less motion'); await p.uncheck('#calm'); check(!/prefers-reduced-motion/.test(await css(p)), 'and off');
            await p.context().close();
        })(), (async () => {
            const p = await open(); await preset(p, 'Fade in'); const t = await p.locator('#track').boundingBox();
            await p.mouse.click(t.x + t.width * .3, t.y + 31); eq(await marks(p), ['0%', '30%', '100%'], 'a tap on the line makes a keyframe'); check(/30% \{\n    opacity: 0\.4\d+;\n    animation-timing-function: cubic-bezier/.test(await css(p)), 'with the value that passed there', await css(p));
            await p.mouse.move(t.x + t.width * .3, t.y + 31); await p.mouse.down(); await p.mouse.move(t.x + t.width * .5, t.y + 31, {steps: 5}); await p.mouse.move(t.x + t.width * .6, t.y + 31, {steps: 5}); await p.mouse.up(); eq(await marks(p), ['0%', '60%', '100%'], 'dragged');
            await p.keyboard.press('ArrowRight'); await p.keyboard.press('Shift+ArrowLeft'); eq(await marks(p), ['0%', '51%', '100%'], 'by keyboard'); await p.keyboard.press('Delete'); eq(await marks(p), ['0%', '100%'], 'removed');
            await undo(p); eq(await marks(p), ['0%', '51%', '100%'], 'and back'); await undo(p); await undo(p); eq(await marks(p), ['0%', '30%', '100%'], 'a drag is one step back');
            const mine = '.a { animation: one 1s; }\n@keyframes one { from { top: 0 } to { top: 9px } }\n@keyframes two { from { left: 0 } to { left: 9px } }';
            await p.evaluate(t => { const d = new DataTransfer(); d.setData('text/plain', t); document.body.dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true})); }, mine);
            eq(await css(p), mine, 'pasted anywhere on the page, letter for letter'); await p.selectOption('#pick', 'two'); check(/^No rule runs/.test(await p.textContent('#notes')), 'the second animation, which nothing runs'); await p.click('#notes button'); check(/\.your-element \{\n  animation: two 1s;/.test(await css(p)), 'gets a rule', await css(p));
            await p.fill('#code', '@keyframes x { 0% { transfrom: none } 50% { opacity: 7px } 100% { color: var(--c) } }'); await p.waitForTimeout(350); const n = await p.textContent('#notes'); check(/no property "transfrom" and skips it. Did you mean transform\?/.test(n) && /"7px" is no value for opacity/.test(n) && /--c comes from your own page/.test(n), 'mistakes are named', n);
            await p.fill('#code', 'gone'); await p.waitForTimeout(350); check(/There is no @keyframes/.test(await p.textContent('#notes')) && (await marks(p)).length === 3, 'nonsense keeps the last animation in sight');
            await p.fill('#code', '.a{background:url(https://example.com/x.png);animation:q 1s}@keyframes q{0%{background-image:url("http://example.com/y.png")}}'); await p.waitForTimeout(350); check(/are not loaded/.test(await p.textContent('#notes')), 'pictures of other hosts stay unasked');
            await p.context().close();
        })(), (async () => {
            const p = await open({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true}), inView = s => p.locator(s).first().evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
            check(await inView('#track') && await inView('#presets') && await inView('.bar .copy'), 'on a phone: presets, preview, timeline and Copy on the first screen'); check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sideways');
            await p.tap('#presets button >> nth=1'); await p.tap('.bar .copy'); check(/fade-in/.test(await p.evaluate(() => navigator.clipboard.readText())), 'two taps to a copied animation');
            await p.tap('#groups button:text-is("Loop")'); check(await p.locator('#presets button:visible').count() === 6 && await p.isVisible('#presets button:has(span[data-n=spin])'), 'every kind of animation is a tap away on a phone'); await p.tap('#tocode'); await p.waitForTimeout(700); check(await p.evaluate(() => { const r = document.getElementById('tabs').getBoundingClientRect(); return document.elementFromPoint(r.left + 20, r.top + r.height / 2).closest('#tabs') !== null; }), 'and the code, below the preview that stays');
            await p.tap('.codes .link'); const link = await p.evaluate(() => navigator.clipboard.readText()); const q = await open({}, link.slice(link.indexOf('#'))); eq(await css(q), await css(p), 'the link brings the same code'); await q.context().close();
            const r = await open({}, '#css=%%%'); check(/drop-in/.test(await css(r)), 'a damaged one brings the example'); await r.context().close(); await p.context().close();
            const s = await open({reducedMotion: 'reduce'}); const a = await stage(s); await s.waitForTimeout(200); check(a === await stage(s) && /less motion/.test(await s.textContent('#still')), 'waits for who wants less motion'); await s.click('#play'); await s.waitForTimeout(300); check(a !== await stage(s), 'and plays when asked'); await s.context().close();
        })());
    }
    const done = await Promise.allSettled(jobs); for (const d of done) if (d.status === 'rejected') check(false, 'a browser suite broke off', d.reason.message);
    check(!thrown.length, 'nothing thrown, no other host asked', [...new Set(thrown)].slice(0, 4).join(' | '));
    await browser.close(); server.close();
}

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
