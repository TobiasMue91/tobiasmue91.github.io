// A small internet on one machine: every player lives in a home of their own (a Linux network namespace) behind a router of their own (another one) that
// translates addresses like a real one, and all routers hang on hub.py, which delays and loses packets. In the middle stand PeerJS's own server software
// under the name 0.peerjs.com and coturn under stun.l.google.com. A browser started in a home has no other way out.
// Needs Linux, root, iproute2, iptables, coturn, openssl, and the npm package `peer` (PEER=<folder that has it in node_modules>).
//   nat: 'home'    a router at home: one port outside per port inside, and answers only from where something was sent (port-restricted cone)
//        'mobile'  a carrier's: another port outside for every address one talks to (symmetric)
//        'office'  a firewall that lets no UDP through but names
//   wifi: another home's name: in the same flat, behind the same router
import {spawn, execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, chmodSync, rmSync, mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const NET = '203.0.113.', SERVER = NET + '2';
export const FLAGS = ['--ignore-certificate-errors', '--no-proxy-server'];
export function missing() {
    if (process.platform !== 'linux' || process.getuid()) return 'root on Linux';
    for (const [tool, pack] of [['ip', 'iproute2'], ['iptables', 'iptables'], ['turnserver', 'coturn'], ['openssl', 'openssl'], ['python3', 'python3']])
        try { execFileSync('sh', ['-c', 'command -v ' + tool]); } catch { return pack; }
    try { peer(); } catch { return 'the npm package peer (npm i --no-save peer@1, or PEER=<folder>)'; }
    return '';
}
const peer = () => createRequire(process.env.PEER ? join(process.env.PEER, 'x.js') : import.meta.url).resolve('peer');

let labs = 0;
export async function openLab(homes) {
    const tag = 'inn' + process.pid + 'abcdefgh'[labs++ % 8] + '-', dir = mkdtempSync(join(tmpdir(), 'netlab-')), children = [], spaces = [];
    const ip = (...a) => execFileSync('ip', a, {stdio:['ignore', 'pipe', 'pipe']}), inside = (ns, ...a) => ip('netns', 'exec', tag + ns, ...a);
    const space = ns => { ip('netns', 'add', tag + ns); spaces.push(tag + ns); inside(ns, 'ip', 'link', 'set', 'lo', 'up'); };
    const start = (cmd, args, ready) => new Promise((ok, no) => {
        const c = spawn(cmd, args, {stdio:['pipe', 'pipe', 'pipe']}); children.push(c);
        let out = ''; const hear = d => { out += d; if (ready.test(out)) ok(c); };
        c.stdout.on('data', hear); c.stderr.on('data', hear);
        c.on('exit', n => no(Error(`${cmd} ended (${n}): ${out.slice(-600)}`)));
    });
    // Also when a test falls over: nothing may be left running, and no network standing.
    let closed = false;
    const sweep = () => { if (closed) return; closed = true; for (const c of children) { c.removeAllListeners('exit'); c.kill('SIGTERM'); } tidy(); };
    process.once('exit', sweep);
    for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => process.exit(1));
    async function close() {
        if (closed) return;
        closed = true; process.off('exit', sweep);
        for (const c of children) { c.removeAllListeners('exit'); c.kill('SIGTERM'); }
        await new Promise(ok => setTimeout(ok, 300));
        tidy();
    }
    function tidy() {
        for (const ns of spaces) { try { ip('netns', 'del', ns); } catch {} rmSync('/etc/netns/' + ns, {recursive:true, force:true}); }
        rmSync(dir, {recursive:true, force:true});
    }
    try {
        // Who has a router: everybody who does not share one, and a second one for those who take their phone outside.
        const routers = [];
        for (const h of homes) { if (!h.wifi) routers.push({name:'r-' + h.name, nat:h.nat || 'home', for:h.name}); if (h.outside) routers.push({name:'m-' + h.name, nat:'mobile', for:h.name}); }
        space('mid'); for (const r of routers) space(r.name);
        const hub = await start('python3', [fileURLToPath(new URL('hub.py', import.meta.url)), ...['mid', ...routers.map(r => r.name)].map(n => tag + n + ':wan')], /ready/);
        const set = (router, {delay = 0, jitter = 0, loss = 0} = {}) => hub.stdin.write(`${tag}${router} ${delay} ${jitter} ${loss}\n`);
        inside('mid', 'ip', 'addr', 'add', SERVER + '/24', 'dev', 'wan'); inside('mid', 'ip', 'link', 'set', 'wan', 'up');
        for (const [i, r] of routers.entries()) {
            const run = (...a) => inside(r.name, ...a), tables = (...a) => run('iptables', '-w', ...a);
            run('ip', 'addr', 'add', NET + (20 + i) + '/24', 'dev', 'wan'); run('ip', 'link', 'set', 'wan', 'up');
            r.lan = r.name[0] === 'm' ? '10.64.7.' : '192.168.1.';
            run('ip', 'link', 'add', 'lan', 'type', 'bridge'); run('ip', 'addr', 'add', r.lan + '1/24', 'dev', 'lan'); run('ip', 'link', 'set', 'lan', 'up');
            run('sh', '-c', 'echo 1 > /proc/sys/net/ipv4/ip_forward');
            tables('-t', 'nat', '-A', 'POSTROUTING', '-o', 'wan', '-j', 'MASQUERADE', ...(r.nat === 'mobile' ? ['--random-fully'] : []));
            tables('-P', 'FORWARD', 'DROP'); tables('-A', 'INPUT', '-i', 'wan', '-j', 'DROP');
            if (r.nat === 'office') tables('-A', 'FORWARD', '-p', 'udp', '!', '--dport', '53', '-i', 'lan', '-j', 'DROP');
            tables('-A', 'FORWARD', '-i', 'lan', '-j', 'ACCEPT'); tables('-A', 'FORWARD', '-m', 'conntrack', '--ctstate', 'ESTABLISHED,RELATED', '-j', 'ACCEPT');
        }
        const plug = (home, router, dev, n) => {
            const end = 'p' + n + dev;
            ip('link', 'add', end, 'netns', tag + router.name, 'type', 'veth', 'peer', 'name', dev, 'netns', tag + home);
            inside(router.name, 'ip', 'link', 'set', end, 'master', 'lan', 'up');
            inside(home, 'ip', 'addr', 'add', router.lan + (10 + n) + '/24', 'dev', dev);
        };
        const route = (home, dev, router) => { inside(home, 'ip', 'link', 'set', dev, 'up'); inside(home, 'ip', 'route', 'replace', 'default', 'via', router.lan + '1', 'dev', dev); };
        const {chromium} = createRequire(import.meta.url)('playwright');
        const places = new Map();
        for (const [n, h] of homes.entries()) {
            space(h.name);
            // `ip netns exec` lays this over /etc.
            mkdirSync('/etc/netns/' + tag + h.name, {recursive:true});
            writeFileSync(`/etc/netns/${tag + h.name}/resolv.conf`, `nameserver ${SERVER}\n`);
            const wifi = routers.find(r => r.name === 'r-' + (h.wifi || h.name)), mobile = routers.find(r => r.name === 'm-' + h.name), exe = join(dir, h.name);
            plug(h.name, wifi, 'wifi', n); route(h.name, 'wifi', wifi);
            if (mobile) plug(h.name, mobile, 'cell', n);
            writeFileSync(exe, `#!/bin/sh\nexec ip netns exec ${tag + h.name} '${chromium.executablePath()}' "$@"\n`); chmodSync(exe, 0o755);
            places.set(h.name, {exe, wifi, mobile, now:wifi, link:h.link || {}});
            set(wifi.name, h.link); if (mobile) set(mobile.name, {delay:45, jitter:25, loss:.01, ...h.outside});
        }
        const pem = join(dir, 'server.pem'), key = join(dir, 'server.key');
        execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', pem, '-days', '30', '-subj', '/CN=0.peerjs.com'], {stdio:'ignore'});
        writeFileSync(join(dir, 'peer.cjs'), `const fs = require('fs'); require(${JSON.stringify(peer())}).PeerServer({port:443, host:'0.0.0.0', path:'/', ssl:{key:fs.readFileSync('${key}'), cert:fs.readFileSync('${pem}')}}, () => console.log('listening'));`);
        const turn = (port, ...more) => start('ip', ['netns', 'exec', tag + 'mid', 'turnserver', '-n', '-L', SERVER, '-p', String(port), '--no-tls', '--no-dtls', '--no-cli', '--log-file=stdout', '--pidfile=' + join(dir, port + '.pid'), ...more], /listener opened on|Relay address to use|Total auth threads/i);
        await Promise.all([start('ip', ['netns', 'exec', tag + 'mid', 'python3', fileURLToPath(new URL('names.py', import.meta.url)), SERVER, '0.peerjs.com', 'stun.l.google.com', 'turn.inn.test'], /ready/), start('ip', ['netns', 'exec', tag + 'mid', process.execPath, join(dir, 'peer.cjs')], /listening/), turn(19302, '--stun-only', '--no-auth'), turn(3478, '-a', '-u', 'inn:inn', '-r', 'inn.test', '-E', SERVER)]);
        return {
            exe:name => places.get(name).exe, close,
            // The cable of a home, for as long as nothing else is said: {delay, jitter, loss}, or nothing for how it was.
            link(name, how) { const p = places.get(name); set(p.now.name, how || (p.now === p.wifi ? p.link : {delay:45, jitter:25, loss:.01})); },
            cut(name) { set(places.get(name).now.name, {loss:1}); },
            // Leaves the house: the Wi-Fi goes, the carrier's network comes; and back.
            outside(name, yes = true) {
                const p = places.get(name); if ((p.now === p.mobile) === yes) return;
                inside(name, 'ip', 'link', 'set', yes ? 'wifi' : 'cell', 'down'); p.now = yes ? p.mobile : p.wifi; route(name, yes ? 'cell' : 'wifi', p.now);
            }
        };
    } catch (e) { await close(); throw e; }
}
