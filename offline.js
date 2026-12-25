/* Turns on the worker (sw.js) that lets opened pages open again without a connection.
   related.js loads this on a first visit; pages without related.js, like the homepage, carry <script src="offline.js" defer></script>.
   Only on the real site (https): a worker on a local server would stand between a test and its page. */
(() => {
    const sw = navigator.serviceWorker, root = new URL('.', document.currentScript.src);
    if (!sw || location.protocol !== 'https:' || root.origin !== location.origin) return;
    const start = async () => {
        const first = !sw.controller;
        try {
            await sw.register(new URL('sw.js', root));
            if (!first) return;
            const worker = (await sw.ready).active;
            // this page came before the worker: tell it what to copy
            worker.postMessage({opened: [location.href, ...new Set(performance.getEntriesByType('resource').map(e => e.name))]});
        } catch (e) { /* a private window, or storage is refused: the site works as ever, only not offline */ }
    };
    if (document.readyState === 'complete') start(); else addEventListener('load', start);
})();
