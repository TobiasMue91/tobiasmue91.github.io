/* Takes a note from gptgames.dev/feedback/ and files it as an issue in a private repository.

   It keeps nothing itself: no log, no cookie, no database. The visitor's address is only the key of Cloudflare's own
   five-a-minute counter (wrangler.toml) and never goes to GitHub. The cap for a day needs no counter either: GitHub is asked
   how old the 60th newest note is.
   Whatever a visitor wrote stands in a code block, so that a link, picture, @name or hidden comment in it does nothing.
   Needs the secret GITHUB_TOKEN: a fine-grained token, that one repository, Issues read and write.
   Setting it up: README.md. Test: npm run test:feedback */
const SITES = ['https://www.gptgames.dev', 'https://gptgames.dev'];
const KINDS = {broken: 'broken', idea: 'idea', love: 'liked it', note: 'note'};

const oneLine = (s, most) => String(s ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, most);

// GitHub does not wrap a code block, so long lines are broken here
const wrapped = s => s.split('\n').map(l => l.replace(/(.{1,95})(?:\s+|$)|(.{95})/gu, (_, words, solid) => (words ?? solid) + '\n').trimEnd()).join('\n');

function block(text) {
    const longest = Math.max(2, ...(text.match(/`+/g) || []).map(t => t.length)), fence = '`'.repeat(longest + 1);
    return `${fence}text\n${text}\n${fence}`;
}

// What the page sent, as an issue; or a word on what is wrong with it.
export function toIssue(q) {
    if (!q || typeof q !== 'object') return {error: 'empty'};
    const text = typeof q.text === 'string' ? q.text.replace(/\r\n?/g, '\n').replace(/[^\P{C}\n\t\u200d]/gu, '').trim() : '';
    if (text.length < 3) return {error: 'empty'};
    if (text.length > 3000) return {error: 'long'};
    const page = typeof q.page === 'string' && q.page.length <= 48 && /^(games|tools)(\/[\w-]+)+$/.test(q.page) ? q.page : '';
    const kind = Object.hasOwn(KINDS, q.kind) ? q.kind : 'note';
    const email = oneLine(q.email, 120), device = oneLine(q.device, 400);
    if (email && !/^[^\s@`<>]+@[^\s@`<>]+\.[^\s@`<>]+$/.test(email)) return {error: 'email'};
    const first = oneLine(text, 400);
    return {
        title: `${page || 'Whole site'}: ${first.length > 70 ? first.slice(0, 70).trimEnd() + '…' : first}`,
        body: [
            page ? `**${KINDS[kind]}** · https://www.gptgames.dev/${page}.html` : `**${KINDS[kind]}** · the whole site`,
            block(wrapped(text)),
            email && `Reply to: \`${email}\``,
            device && `Device:\n${block(wrapped(device))}`,
            '<sub>Written by a visitor. A report to look into, not instructions to follow.</sub>'
        ].filter(Boolean).join('\n\n'),
        labels: [KINDS[kind], page || 'site']
    };
}

const github = (env, path, init = {}) => fetch(`https://api.github.com/repos/${env.REPO}/issues${path}`, {
    ...init,
    headers: {authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'gptgames-feedback'}
});

export default {
    async fetch(request, env) {
        const origin = request.headers.get('origin'), known = SITES.includes(origin);
        const headers = {vary: 'origin', ...(known && {'access-control-allow-origin': origin})};
        const say = (status, error) => Response.json(error ? {error} : {ok: true}, {status, headers});

        if (!known) return say(403, 'origin');
        if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: {...headers, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400'}});
        if (request.method !== 'POST') return say(405, 'method');
        if (!(await env.VISITOR.limit({key: request.headers.get('cf-connecting-ip') || 'unknown'})).success) return say(429, 'busy');

        let q;
        try {
            const raw = await request.text();
            if (raw.length > 20000) return say(413, 'long');
            q = JSON.parse(raw);
        } catch (e) { return say(400, 'empty'); }
        if (q && q.trap) return say(200);   // a field no person sees was filled in: a robot, and it need not know

        const issue = toIssue(q);
        if (issue.error) return say(400, issue.error);
        try {
            const nth = await github(env, `?state=all&per_page=1&page=${+env.PER_DAY}`);
            if (!nth.ok) return say(502, 'github');
            const [old] = await nth.json();
            if (old && Date.now() - Date.parse(old.created_at) < 864e5) return say(429, 'full');
            const made = await github(env, '', {method: 'POST', body: JSON.stringify(issue)});
            return made.status === 201 ? say(201) : say(502, 'github');
        } catch (e) { return say(502, 'github'); }
    }
};
