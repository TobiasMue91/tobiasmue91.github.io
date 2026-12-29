/* The HTML of a web page somewhere else, for tools that offer "fetch a page".

     <script src="../readpage.js"></script>        in the head, right after the viewport tag

     const {html, by} = await readPage('https://example.com/page', {signal});      // by: '' (the site itself) or the relay's name; {direct: true}: ask no relay
     catch (e): aborted by the page's own signal, or e.tried says in words what each way answered

   A browser lets no page read another site unless that site allows it, so after asking the site itself the address goes to a public relay. Those come and go:
   on 2026-12-29 corsproxy.io had shut its free door, AllOrigins failed 17 of 18 pages, and nothing had told us. So they stand
   here once, in the order they are asked, each with a time limit, and `node .claude/skills/free-choice/probes/outside.mjs` asks them whether they still answer.
   Microlink gives a visitor five pages a day (microlink.io/docs/api/basics/rate-limit), AllOrigins has no limit and often no answer. A page never relies on them:
   it always offers a way that needs nobody (copy the page, paste it here), and says who is asked, because the relay sees the address.
   An address of the visitor's own network, or one with a password in it, is never given to a relay.
   Test: npm run test:readpage */
(() => {
    const e = encodeURIComponent;
    const WAYS = [
        {name: '', wait: 6000, url: u => u, read: r => r.text()},
        {name: 'Microlink', wait: 15000, url: u => 'https://api.microlink.io/?meta=false&data.html.selector=html&data.html.attr=outerHTML&url=' + e(u), read: async r => ((await r.json()).data || {}).html},
        {name: 'AllOrigins', wait: 12000, url: u => 'https://api.allorigins.win/raw?url=' + e(u), read: r => r.text()},
    ];
    // Nothing out there can reach these, and nobody has to know of them.
    const own = u => u.username || u.password || !u.hostname.includes('.') || /^(127|10|0|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))(\.\d+)+$|\.(local|localhost|internal|lan|home|test|corp|intranet)\.?$|^home\.arpa$|\.home\.arpa$/i.test(u.hostname);

    self.readPage = async (address, {signal, direct} = {}) => {
        const u = new URL(address), tried = [];
        for (const way of direct || own(u) ? WAYS.slice(0, 1) : WAYS) {
            const stop = new AbortController(), end = () => stop.abort(), who = way.name || 'the site';
            if (signal) { if (signal.aborted) throw new DOMException('stopped', 'AbortError'); signal.addEventListener('abort', end); }
            let late = false;
            const timer = setTimeout(() => { late = true; end(); }, way.wait);
            try {
                const r = await fetch(way.url(u.href), {signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer'});
                if (!r.ok) tried.push(r.status === 429 ? `${who} has given this connection all its free pages for today` : `${who} answered with error ${r.status}`);
                else {
                    const html = await way.read(r);
                    if (html && html.trim()) return {html, by: way.name};
                    tried.push(`${who} sent an empty page`);
                }
            } catch (x) {
                if (signal && signal.aborted) throw new DOMException('stopped', 'AbortError');
                tried.push(late ? `${who} did not answer in time` : way.name ? `${who} could not be reached` : 'the site does not let other pages read it');
            } finally {
                clearTimeout(timer);
                if (signal) signal.removeEventListener('abort', end);
            }
        }
        throw Object.assign(new Error('the page could not be read'), {tried});
    };
})();
