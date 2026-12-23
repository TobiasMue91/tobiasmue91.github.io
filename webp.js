/* WebP pictures can be saved in Safari and on every iPhone.

     <script src="../webp.js"></script>        in the head, right after the viewport tag, before the page's own scripts

   Safari shows WebP but cannot write it: asked for one, canvas.toBlob() silently hands over a PNG, which pages then saved
   as "photo.webp", several times the size. (Every browser on an iPhone is Safari inside.) Where that is so, this makes
   canvas.toBlob(cb, 'image/webp', quality) and convertToBlob({type: 'image/webp'}) give a real WebP, off the main thread.
   Any other type, and any browser that writes WebP itself, is left alone.
   A worker of the page's own that calls convertToBlob needs it too: put `webpWorker` in front of its source,
     new Blob([webpWorker, source])        ('' where there is nothing to do)
   self.webpAdded is true where this stands in, on the page and in such a worker; a page that asks whether the browser writes WebP asks that as well.
   canvas.toDataURL('image/webp') has to answer at once and stays a PNG there: use toBlob.
   The encoder (Google's libwebp, 0.14 MB, from jsDelivr, pinned by hash) is fetched for the first WebP, never before.
   Without a connection toBlob gives null, as it does for any picture it cannot encode, and the reason is said on the page.
   Test: npm run test:webp */
(() => {
    const CDN = 'https://cdn.jsdelivr.net/npm/@jsquash/webp@1.5.0/codec/enc/';
    const FAST = {file: 'webp_enc_simd', js: 'sha384-QrEpD/WcTLfWXS+aXsSS2uMNEOjUdK9YEMYa9dazNsg9EwZa9Dlogpjr1h2brS7C', wasm: 'sha384-ECPE5bqjLueJiWSufsQGiOH1+wY5Z0io55SJxKOXrxhxb/bEF/txOCQez2ABTMg2'};
    const PLAIN = {file: 'webp_enc', js: 'sha384-+NybhuNYvhOCu52DiwXVrsgEsGfQwDrgazWPdVRcBZ3DfgCsbIzV4ADZJdShYmTT', wasm: 'sha384-5pp8Sua04ZAgzA3LRivE+IYO5SQYGnP/O+vSbXmVhcmsO8vWK16Ae7EaO/6JWqyl'};
    // A module with one SIMD instruction: iPhones before iOS 16.4 do not take it.
    const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
    const OFFLINE = 'Saving as WebP needs an internet connection once. Connect and try again, or choose another format.';
    const FAILED = 'This picture could not be saved as WebP: it may be too large for this device. Try a smaller size or another format.';
    const PATIENCE = 25000;             // ms for a download that neither arrives nor fails
    const MAX_SIDE = 16383;             // the format's own limit
    const LOSSLESS_AREA = 4e6;          // above it lossless takes more memory than a phone may have
    const BIG_HEAP = 64e6;              // bytes; a heap never shrinks, so after a photo over some 4 megapixels it is thrown away
    const isWebp = type => String(type).toLowerCase() === 'image/webp';
    const inPage = typeof document !== 'undefined';

    // ---------- the encoder: runs in a worker, never on the page ----------
    let parts = null, coder = null;
    const get = (name, integrity, signal) => fetch(CDN + name, {integrity, signal}).then(r => { if (!r.ok) throw 0; return r; });
    function fetched() {
        return parts ||= (async () => {
            const v = WebAssembly.validate(SIMD) ? FAST : PLAIN;
            const stop = new AbortController(), clock = setTimeout(() => stop.abort(), PATIENCE);
            const [js, wasm] = await Promise.all([get(v.file + '.js', v.js, stop.signal).then(r => r.text()), get(v.file + '.wasm', v.wasm, stop.signal).then(r => r.arrayBuffer())]);
            clearTimeout(clock);
            // It comes as a module, which a classic worker cannot import().
            const src = js.replaceAll('import.meta', `({url: ${JSON.stringify(CDN)}})`).replace(/export default Module;?\s*$/, 'self.WebpEncoder = Module;');
            const url = URL.createObjectURL(new Blob([src], {type: 'text/javascript'}));
            importScripts(url);
            URL.revokeObjectURL(url);
            return WebAssembly.compile(wasm);
        })().catch(() => { parts = null; throw new Error(OFFLINE); });
    }
    async function encode(...picture) {
        const compiled = await fetched();
        try { return await run(compiled, ...picture); }
        catch (e) { coder = null; throw new Error(FAILED); }        // out of memory, mostly: the library's own words help nobody
    }
    async function run(compiled, data, w, h, quality) {
        coder ||= self.WebpEncoder({noInitialRun: true, instantiateWasm: (imports, done) => { const i = new WebAssembly.Instance(compiled, imports); done(i); return i.exports; }});
        const M = await coder;
        const q = typeof quality === 'number' && quality >= 0 && quality <= 1 ? quality : 0.8;
        const lossless = q === 1 && w * h <= LOSSLESS_AREA;       // quality 1 is lossless in Chrome, too
        const out = M.encode(data, w, h, {
            quality: lossless ? 20 : q * 100, lossless: +lossless, method: lossless ? 0 : 3,
            target_size: 0, target_PSNR: 0, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1,
            show_compressed: 0, preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, exact: 0,
            image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0,
        });
        if (M.HEAPU8.length > BIG_HEAP) coder = null;
        return out ? new Blob([out], {type: 'image/webp'}) : null;
    }

    // The page's helper: this very file, started as a worker.
    if (!inPage && self.name === 'webp.js') {
        let line = Promise.resolve();
        onmessage = ({data: m}) => { line = line.then(() => encode(m.data, m.w, m.h, m.quality)).then(blob => postMessage({id: m.id, blob}), e => postMessage({id: m.id, error: e.message})); };
        return;
    }

    // ---------- in front of the canvas ----------
    if (inPage) {
        window.webpAdded = false;
        window.webpWorker = '';
        const c = document.createElement('canvas');
        c.width = c.height = 1;
        if (c.toDataURL('image/webp').startsWith('data:image/webp') || !window.WebAssembly || !window.Worker) return;
        window.webpAdded = true;
        window.webpWorker = `try { importScripts(${JSON.stringify(document.currentScript.src)}); } catch (e) {}\n`;
    }

    else self.webpAdded = true;

    // The pixels as they are now: the page may go on drawing.
    function pixels(canvas) {
        const {width: w, height: h} = canvas;
        let x = canvas.getContext('2d');
        if (!x) {                       // a WebGL canvas
            const copy = inPage ? document.createElement('canvas') : new OffscreenCanvas(w, h);
            copy.width = w; copy.height = h;
            x = copy.getContext('2d');
            x.drawImage(canvas, 0, 0);
        }
        return x.getImageData(0, 0, w, h, {colorSpace: 'srgb'}).data;
    }
    const fits = c => c.width > 0 && c.height > 0 && c.width <= MAX_SIDE && c.height <= MAX_SIDE;

    let helper = null, count = 0, rest = 0;
    const waiting = new Map();
    function away(data, w, h, quality) {
        clearTimeout(rest);
        if (!helper) {
            helper = new Worker(SRC, {name: 'webp.js'});
            const settle = (id, how, what) => {
                const job = waiting.get(id);
                waiting.delete(id);
                if (job) job[how](what);
                if (!waiting.size) { clearTimeout(rest); rest = setTimeout(stop, 10000); }     // gives a phone its memory back
            };
            helper.onmessage = ({data: m}) => m.error ? settle(m.id, 'no', new Error(m.error)) : settle(m.id, 'yes', m.blob);
            helper.onerror = () => { stop(); for (const id of [...waiting.keys()]) settle(id, 'no', new Error(OFFLINE)); };
        }
        return new Promise((yes, no) => {
            waiting.set(++count, {yes, no});
            helper.postMessage({id: count, data, w, h, quality}, [data.buffer]);
        });
    }
    const stop = () => { if (helper) helper.terminate(); helper = null; };
    const SRC = inPage && document.currentScript.src;
    const make = inPage ? away : encode;

    if (inPage) {
        const toBlob = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
            if (!isWebp(type) || !fits(this)) return toBlob.call(this, isWebp(type) ? () => done(null) : done, type, quality);
            make(pixels(this), this.width, this.height, quality).catch(e => { say(e.message); return null; }).then(done);
        };
    }
    if (typeof OffscreenCanvas !== 'undefined' && OffscreenCanvas.prototype.convertToBlob) {
        const convertToBlob = OffscreenCanvas.prototype.convertToBlob;
        OffscreenCanvas.prototype.convertToBlob = async function (o) {
            if (!o || !isWebp(o.type)) return convertToBlob.call(this, o);
            const blob = fits(this) && await make(pixels(this), this.width, this.height, o.quality);
            if (!blob) throw new DOMException(FAILED, 'EncodingError');
            return blob;
        };
    }

    let pill = null;
    function say(text) {
        if (!pill) {
            pill = document.createElement('div');
            pill.setAttribute('role', 'status');
            pill.style.cssText = 'all:initial;position:fixed;left:50%;bottom:max(20px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483647;' +
                'box-sizing:border-box;width:max-content;max-width:calc(100vw - 32px);padding:11px 18px;border-radius:22px;background:#16181d;color:#fff;' +
                'font:500 15px/1.35 system-ui,sans-serif;text-align:center;box-shadow:0 0 0 1px #ffffff40,0 6px 24px #0006;pointer-events:none';
        }
        const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
        if (pill.parentNode !== host) host.append(pill);
        pill.textContent = text;
        clearTimeout(pill.timer);
        pill.timer = setTimeout(() => pill.remove(), 7000);
    }
})();
