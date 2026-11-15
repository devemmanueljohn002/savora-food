/*
 * Savora Food service worker.
 *
 * Purpose: make the PWA installable (Chrome/Android install prompt, Trusted
 * Web Activity packaging) without changing how the app talks to the network.
 *
 * This worker is deliberately a pass-through: it has a fetch listener so the
 * browser treats the app as installable, but it never calls respondWith(), so
 * every request — session cookies, /api routes, Paystack checkout, vendor and
 * rider dashboards — keeps going straight to the live server. No caching is
 * performed, so there is no stale-data or stale-auth risk.
 */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Intentionally empty: no respondWith() => default network behaviour.
self.addEventListener("fetch", () => {});