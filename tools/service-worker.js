// The AI Translator once registered a worker of its own here, which did nothing but stand before every page in tools/.
// Browsers that still have it get this one: it takes itself away, and the site's own worker (/sw.js) covers those pages.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.registration.unregister()));
