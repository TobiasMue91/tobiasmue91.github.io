// Opens pages in a real WebKit (Safari's engine) and a real Firefox, and prints what goes wrong there; everything else in this repository runs in Chromium only.
//   node .claude/skills/free-choice/probes/engines.mjs --install                     once per container, about a minute: apt, ftp.mozilla.org, conda-forge; nothing goes into the repository
//   node .claude/skills/free-choice/probes/engines.mjs image_editor snake            these pages, in both
//   node .claude/skills/free-choice/probes/engines.mjs --webkit --all [--shots=dir]  every page in one engine, about five minutes in WebKit and three in Firefox (run it in the background)
//   node .claude/skills/free-choice/probes/engines.mjs --install-old                 ten seconds, after --install: WebKit of early 2022, the engine of Safari 15.4, for what an iPhone 6s, 7 or SE shows
//   node .claude/skills/free-choice/probes/engines.mjs --safari15 --all              every page in it, two minutes. It has no WebGL 2, which iPhones have since iOS 15; games/scatter.html is too slow for it here, as for the new one
//   Not Safari's but this build's own: a sprite whose target is under half a unit wide is not drawn (cairo/CairoOperations.cpp: Curling's stones), and variable fonts come out hairline thin.
// Prints a page's uncaught errors, console.error and sideways overflow. Three pages in a hundred "time out" while others run beside them: ask for those again alone.
//
// To do something on a page, import `start` and `serve` (a click, then what the page shows or saves is where faults hide: every page opened cleanly, and yet the Photo Editor's sliders did nothing):
//   import {start, serve, sleep} from './engines.mjs';
//   const base = await serve(), d = await start('webkit');          // or 'firefox', 'safari15'
//   await d.go(base + 'tools/image_editor.html'); console.log(await d.js(() => 'filter' in CanvasRenderingContext2D.prototype)); await d.quit();
//   d.wait(async () => ...) for something that takes time, d.shot() for a PNG, d.pdf() for a page on paper (Firefox), d.click(css), d.type(css, text). At most a few MB can come back at once.
// WebKit's driver stops answering once a page holds a frame that d.js() put there, or Contents May Vary's lake: let the page make its frames itself and read the result from document.title.
// WebKit is slow while d.js() asks a page that is still busy: Sudoku seemed to load for 15 s and takes 0.2 s when left alone. Measure inside the page.
// What it is not: an iPhone. WebKitGTK draws and plays sound through other libraries, reads WebM and Ogg, has no touch, no HEIC, a window at least 447 px wide and no graphics card here, so
// its speed says little. What it shares with Safari is what counts for most faults: which features exist, how JavaScript and CSS are read. Other hosts are not reachable from it (a page that needs a library says so).
import {spawn, execSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync, writeFileSync, existsSync, statSync, mkdirSync, cpSync, readdirSync} from 'node:fs';
import {join, extname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url)), DIR = process.env.ENGINES || join(tmpdir(), 'engines');
const MINI = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', SCREEN = ':78';
const OLD = join(DIR, 'safari15'), OLDLIB = join(OLD, 'root/usr/lib/x86_64-linux-gnu'), OLDHOME = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.0', HERE = {webkit: MINI, safari15: join(OLDHOME, 'MiniBrowser'), firefox: join(DIR, 'bin/geckodriver')};
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg'};
export const sleep = ms => new Promise(done => setTimeout(done, ms));

function install() {
    const sh = (c, o = {}) => execSync(c, {stdio: ['ignore', 'ignore', 'inherit'], shell: '/bin/bash', ...o});
    mkdirSync(DIR, {recursive: true});
    sh('apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends webkit2gtk-driver xvfb zstd unzip xz-utils libgtk-3-0t64 libdbus-glib-1-2 libxt6t64 gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-libav');
    if (!existsSync(join(DIR, 'firefox/firefox'))) {
        const v = JSON.parse(execSync('curl -sf https://product-details.mozilla.org/1.0/firefox_versions.json')).LATEST_FIREFOX_VERSION;
        sh(`curl -sf https://ftp.mozilla.org/pub/firefox/releases/${v}/linux-x86_64/en-US/firefox-${v}.tar.xz | tar xJ -C '${DIR}'`);
    }
    if (!existsSync(join(DIR, 'bin/geckodriver')))
        sh(`curl -sf -o g.conda https://conda.anaconda.org/conda-forge/linux-64/geckodriver-0.37.1-hbf1d777_0.conda && unzip -qo g.conda && for f in pkg-*.tar.zst; do zstd -dcq "$f" | tar x; done`, {cwd: DIR});
    console.log('ready: ' + MINI + ', ' + join(DIR, 'firefox/firefox'));
}

// WebKitGTK 2.36.0, the engine of Safari 15.4, from Ubuntu 22.04. It runs on this system's own C library beside the new one: its libraries stay in a folder of their own, only its helper programs
// have to lie where they were built for, a path nothing else uses. apt checks the packages' signatures.
function installOld() {
    const sh = (c, o = {}) => execSync(c, {stdio: ['ignore', 'ignore', 'inherit'], shell: '/bin/bash', ...o}), apt = join(OLD, 'apt');
    for (const d of ['lists/partial', 'cache/archives/partial', 'debs']) mkdirSync(join(apt, d), {recursive: true});
    writeFileSync(join(apt, 'sources.list'), 'deb [arch=amd64 signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] http://archive.ubuntu.com/ubuntu jammy main universe\n');
    writeFileSync(join(apt, 'status'), '');
    writeFileSync(join(apt, 'conf'), `Dir::Etc::sourcelist "${apt}/sources.list";\nDir::Etc::sourceparts "/dev/null";\nDir::State::lists "${apt}/lists";\nDir::State::status "${apt}/status";\nDir::Cache "${apt}/cache";\nAcquire::Languages "none";\nAPT::Sandbox::User "root";\n`);
    sh('DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends libopengl0 libnotify4');
    sh('apt-get update -qq && apt-get download -qq webkit2gtk-driver libwebkit2gtk-4.0-37 libjavascriptcoregtk-4.0-18 libicu70 libsoup2.4-1 libwoff1', {cwd: join(apt, 'debs'), env: {...process.env, APT_CONFIG: join(apt, 'conf')}});
    for (const f of readdirSync(join(apt, 'debs'))) sh(`dpkg-deb -x '${f}' '${join(OLD, 'root')}'`, {cwd: join(apt, 'debs')});
    if (!existsSync(OLDHOME)) cpSync(join(OLDLIB, 'webkit2gtk-4.0'), OLDHOME, {recursive: true});
    console.log('ready: ' + HERE.safari15);
}

// The repository on a port of its own. Every page notes its errors in __errors. `change(path, bytes)` may hand back another file, null for "not found".
export async function serve(change = (_, b) => b) {
    const NOTE = `<script>window.__errors=[];addEventListener('error',e=>{if(e.message)__errors.push(e.message+' (line '+e.lineno+')')});addEventListener('unhandledrejection',e=>__errors.push('rejected: '+(e.reason&&e.reason.message||e.reason)));(c=>{console.error=function(){__errors.push('console: '+[].map.call(arguments,String).join(' ').slice(0,150));c.apply(console,arguments)}})(console.error)</script>`;
    const server = createServer((q, r) => {
        const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(ROOT, path);
        let b = f.startsWith(ROOT) && existsSync(f) && statSync(f).isFile() ? change(path, readFileSync(f)) : null;
        if (!b) return r.writeHead(404).end();
        if (extname(f) === '.html') b = Buffer.from(b.toString().replace(/<head[^>]*>/i, h => h + NOTE));
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(b);
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    server.unref();
    return `http://127.0.0.1:${server.address().port}/`;
}

// serve(ios15) for pages in safari15: Ubuntu's build has an unfinished draft of container queries switched on, which no iPhone before iOS 16 has.
export const ios15 = (path, b) => path.endsWith('.html') ? Buffer.from(b.toString().replace(/container-type\s*:/g, 'no-container:').replace(/@container[^{]*/g, '@media not all').replace(/([\d.])cq(h|w|i|b|min|max)\b/g, '$1nocq$2')) : b;

let port = 4500 + Math.floor(Math.random() * 3000), screen = null;
const alive = new Set();
process.on('exit', () => { for (const p of [...alive, screen]) if (p) try { process.kill(-p.pid); } catch (e) {} });
// A browser of its own, driven over WebDriver. Quit it, or it goes with this process.
export async function start(engine, {width = 1280, height = 800} = {}) {
    if (!existsSync(HERE[engine])) throw new Error(`not here yet: run engines.mjs ${engine === 'safari15' ? '--install-old' : '--install'}`);
    if (!process.env.DISPLAY && !screen) { screen = spawn('Xvfb', [SCREEN, '-screen', '0', '1600x1200x24'], {stdio: 'ignore', detached: true}); screen.unref(); await sleep(700); }
    const at = port++, nowhere = 'http://127.0.0.1:9';
    const env = {...process.env, DISPLAY: process.env.DISPLAY || SCREEN, HOME: DIR, http_proxy: nowhere, https_proxy: nowhere, HTTP_PROXY: '', HTTPS_PROXY: '', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1', LIBGL_ALWAYS_SOFTWARE: '1', ...engine === 'safari15' && {LD_LIBRARY_PATH: OLDLIB}};
    const proc = engine === 'firefox' ? spawn(join(DIR, 'bin/geckodriver'), ['--port', at, '--binary', join(DIR, 'firefox/firefox'), '--websocket-port', 0], {env, stdio: 'ignore', detached: true})
        : spawn(engine === 'safari15' ? join(OLD, 'root/usr/bin/WebKitWebDriver') : 'WebKitWebDriver', ['--port=' + at], {env, stdio: 'ignore', detached: true});
    proc.unref(); alive.add(proc);
    const call = async (method, path, body) => {
        const r = await fetch(`http://127.0.0.1:${at}${path}`, {method, headers: body ? {'content-type': 'application/json'} : {}, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000)});
        const {value} = await r.json();
        if (value && value.error) throw new Error(`${value.error}: ${value.message}`.slice(0, 300));
        return value;
    };
    for (let i = 0; i < 60; i++) { try { await call('GET', '/status'); break; } catch (e) { await sleep(100); } }
    const wants = engine === 'firefox' ? {'moz:firefoxOptions': {args: ['-headless'], prefs: {'network.proxy.type': 1, 'network.proxy.http': '127.0.0.1', 'network.proxy.http_port': 9, 'network.proxy.ssl': '127.0.0.1', 'network.proxy.ssl_port': 9, 'network.proxy.no_proxies_on': '127.0.0.1'}}}
        : {'webkitgtk:browserOptions': {binary: HERE[engine], args: ['--automation']}};
    const {sessionId} = await call('POST', '/session', {capabilities: {alwaysMatch: {...wants, pageLoadStrategy: 'eager', timeouts: {script: 25000, pageLoad: 15000}}}}), S = '/session/' + sessionId;
    const run = (kind, f, args) => call('POST', `${S}/execute/${kind}`, {args, script: kind === 'sync' ? `return (${f}).apply(null, arguments)` : `const a = [...arguments], done = a.pop(); (${f})(...a).then(done, e => done('failed: ' + e))`});
    const element = async css => Object.values(await call('POST', S + '/element', {using: 'css selector', value: css}))[0];
    await call('POST', S + '/window/rect', {width, height}).catch(() => {});
    return {
        go: url => call('POST', S + '/url', {url}), js: (f, ...args) => run('sync', f, args), wait: (f, ...args) => run('async', f, args),
        shot: async () => Buffer.from(await call('GET', S + '/screenshot'), 'base64'),
        pdf: async (page = {width: 21, height: 29.7}) => Buffer.from(await call('POST', S + '/print', {page, background: false}), 'base64'),     // what Firefox prints; WebKitGTK cannot
        click: async css => call('POST', `${S}/element/${await element(css)}/click`, {}), type: async (css, text) => call('POST', `${S}/element/${await element(css)}/value`, {text}),
        quit: async () => { await Promise.race([call('DELETE', S).catch(() => {}), sleep(3000)]); alive.delete(proc); try { process.kill(-proc.pid); } catch (e) {} },
    };
}

async function sweep(engine, paths, shots) {
    const base = await serve(engine === 'safari15' ? ios15 : undefined), todo = [...paths];
    if (shots) mkdirSync(shots, {recursive: true});
    await Promise.all(Array.from({length: Math.min(4, paths.length)}, async () => {
        let d = await start(engine);
        for (let path; path = todo.shift();) {
            try {
                await d.go(base + path); await sleep(900);
                const {errors, wide} = await d.js(() => ({errors: [...new Set(window.__errors)], wide: document.documentElement.scrollWidth - innerWidth}));
                if (errors.length || wide > 1 || paths.length < 20) console.log(`${engine}  ${path}  ${wide > 1 ? `${wide} px too wide  ` : ''}${errors.join(' | ').slice(0, 300) || 'no error'}`);
                if (shots) writeFileSync(join(shots, `${engine}_${path.replace(/\W+/g, '_')}.png`), await d.shot());
            } catch (e) { console.log(`${engine}  ${path}  ${e.message}`); await d.quit(); d = await start(engine); }
        }
        await d.quit();
    }));
    console.log(`${engine}: ${paths.length} pages`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const args = process.argv.slice(2), names = args.filter(a => !a.startsWith('--')), has = a => args.includes(a);
    if (has('--install')) install();
    if (has('--install-old')) installOld();
    const all = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`))).map(e => ({id: e.id, path: (e.url || `${k}/${e.id}.html`).split('?')[0]}))).filter(e => existsSync(join(ROOT, e.path)));
    for (const n of names) if (!all.some(e => e.id === n)) throw new Error('not in the catalogue: ' + n);
    const paths = all.filter(e => has('--all') || names.includes(e.id)).map(e => e.path), shots = args.find(a => a.startsWith('--shots='))?.slice(8);
    for (const engine of ['webkit', 'firefox', 'safari15']) if (paths.length && (has('--' + engine) || engine !== 'safari15' && !['--webkit', '--firefox', '--safari15'].some(has))) await sweep(engine, paths, shots);
    process.exit(0);
}
