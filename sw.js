// The home page once registered an offline service worker here. Nothing registers it any more, but
// browsers that did still run it and would show its years-old copy of the home page when offline.
// This one removes itself and that copy.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
    event.waitUntil(caches.delete('pwabuilder-page').then(() => self.registration.unregister()));
});
