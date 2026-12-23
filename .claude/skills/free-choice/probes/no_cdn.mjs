// Which pages throw while they open when no other host answers (a blocker, a firewall, a CDN that is down)?
// node .claude/skills/free-choice/probes/no_cdn.mjs [--tools] [id ...]   A page that throws may still work: use it by hand.
import {pages, each} from './site.mjs';
const bad = [], list = pages(undefined, /<script[^>]+src="https?:\/\//);
await each(list, async (page, id, open) => {
    const errors = new Set(); page.on('pageerror', e => errors.add(e.message.split('\n')[0].slice(0, 90)));
    await open();
    if (errors.size) bad.push(`${id}: ${[...errors].join(' | ')}`);
});
console.log(`${bad.length} of ${list.length} pages with a script from another host throw without it\n${bad.sort().join('\n')}`);
