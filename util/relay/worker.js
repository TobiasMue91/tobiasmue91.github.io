/* Hands a page of gptgames.dev the key to a relay (TURN), for two devices that cannot reach each other directly: mobile networks and offices often
   allow no other way. The relay itself is Cloudflare Realtime TURN. It passes on what the two say to each other, encrypted from device to device.

   It keeps nothing: no log, no cookie, no database. The visitor's address is only the key of Cloudflare's own counter (wrangler.toml).
   Needs the secrets TURN_KEY_ID and TURN_KEY_API_TOKEN. What a page gets is a key of its own that runs out after HOURS.
   Setting it up: README.md. Test: npm run test:relay */
const SITES = ['https://www.gptgames.dev', 'https://gptgames.dev'];
// Three ways in are enough, each more makes a browser slower: the quick one, one for networks without UDP, one that looks like any https page.
const WAYS = /^(stun:[^?]+:3478|turn:[^?]+:3478\?transport=udp|turn:[^?]+:80\?transport=tcp|turns:[^?]+:443\?transport=tcp)$/;

export default {
    async fetch(request, env) {
        const origin = request.headers.get('origin'), known = SITES.includes(origin);
        const headers = {vary: 'origin', 'cache-control': 'no-store', ...(known && {'access-control-allow-origin': origin})};
        const say = (status, what) => Response.json(what, {status, headers});

        if (!known) return say(403, {error: 'origin'});
        if (request.method !== 'POST') return say(405, {error: 'method'});
        if (!(await env.VISITOR.limit({key: request.headers.get('cf-connecting-ip') || 'unknown'})).success) return say(429, {error: 'busy'});
        try {
            const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
                method: 'POST',
                headers: {authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'content-type': 'application/json'},
                body: JSON.stringify({ttl: env.HOURS * 3600})
            });
            if (!r.ok) return say(502, {error: 'relay'});
            const {iceServers} = await r.json();
            return say(200, {iceServers: iceServers.map(s => ({...s, urls: [s.urls].flat().filter(u => WAYS.test(u))})).filter(s => s.urls.length)});
        } catch (e) { return say(502, {error: 'relay'}); }
    }
};
