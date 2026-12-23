// Which buttons, fields, links and pictures have no name a screen reader could say, and which text is too faint to read?
//   AXE=/path/to/axe-core/axe.min.js node .claude/skills/free-choice/probes/names.mjs [--tools] [--json=out.json] [id ...]
// First screens only, about a minute for each kind. npm i --no-save axe-core provides the file; Chromium only, no server.
import {readFileSync, writeFileSync} from 'node:fs';
import {pages, each} from './site.mjs';

const axe = readFileSync(process.env.AXE || 'node_modules/axe-core/axe.min.js', 'utf8');
const NAMES = ['button-name', 'label', 'select-name', 'input-button-name', 'link-name', 'image-alt', 'aria-input-field-name', 'aria-toggle-field-name', 'aria-command-name'];
const out = {};
await each(pages(), async (page, id) => {
    await page.evaluate(axe);
    const found = await page.evaluate(names => axe.run(document, {runOnly: {type: 'rule', values: [...names, 'color-contrast']}, resultTypes: ['violations']})
        .then(r => r.violations.flatMap(v => v.nodes.map(n => ({rule: v.id, at: n.target.join(' '), html: n.html.slice(0, 140), ratio: n.any[0]?.data?.contrastRatio, px: n.any[0]?.data?.fontSize})))), NAMES);
    if (found.length) out[id] = found;
});
const json = process.argv.find(a => a.startsWith('--json='));
if (json) writeFileSync(json.slice(7), JSON.stringify(out, null, 1));
const count = (list, f) => list.filter(f).length;
for (const [title, f] of [['without a name', v => v.rule !== 'color-contrast'], ['text under 3:1', v => v.ratio < 3]]) {
    const hit = Object.entries(out).map(([id, l]) => [id, count(l, f)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    console.log(`${title}: ${hit.reduce((s, x) => s + x[1], 0)} on ${hit.length} pages: ${hit.map(x => x.join(' ')).join(', ')}`);
}
