/* Ashen Veil Service Worker — safe offline shell cache (HTTP/HTTPS only). */
const CACHE_NAME = 'ashen-veil-shell-v4';

const APP_SHELL = [
  './Ashen_Veil_Arene_4v4.html',
  './ashen.css',
  './story.css',
  './ashen-app.mjs',
  './manifest.json',
  './favicon.svg',
  './src/core/sim.mjs',
  './src/core/vkp1-4v4.mjs',
  './src/net/protocol.mjs',
  './src/net/client-net.mjs',
  './src/storage/vault.mjs',
  './src/i18n/strings.mjs',
  './src/audio/sound.mjs',
  './src/skins/skin-manager.mjs',
  './src/replay/replay-controller.mjs',
  './src/render/arena-renderer.mjs',
  './src/input/input-controller.mjs',
  './src/ui/shell-presenter.mjs',
  './src/juice/combat-juice.mjs',
  './src/audio/voice-director.mjs',
  './src/story/bestiary.mjs',
  './src/story/campaign.mjs',
  './src/story/qte-engine.mjs',
  './src/story/story-director.mjs',
  './assets/basalte.webp',
  './assets/mur.webp',
  './assets/pilier.webp',
  './assets/ambre.webp',
  './assets/ethere.webp',
  './assets/bg.webp',
  './assets/photoArena.webp',
  './assets/bossArt.webp',
  './assets/squadArt.webp',
  '../../engine/portal-bridge.mjs',
  '../../engine/audio-mixer.mjs',
  '../../engine/vkp1-codec.mjs',
  '../../engine/exact-numerics.mjs',
  '../../engine/rpg-systems.mjs',
];

function shouldBypass(request, url) {
  if (request.method !== 'GET') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  if (url.origin !== self.location.origin) return true;
  if (url.searchParams.get('hud') === '0') return true;
  const p = url.pathname;
  if (p.endsWith('/ws') || p.includes('/ws/')) return true;
  if (p.endsWith('/health') || p.includes('/health/')) return true;
  if (p.includes('/arena-api')) return true;
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL.map((entry) =>
            cache.add(new Request(entry, { cache: 'reload' })).catch(() => undefined),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('ashen-veil-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }
  if (shouldBypass(event.request, url)) return;

  const isNavigate = event.request.mode === 'navigate';
  if (isNavigate) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(event.request).then((hit) => hit || caches.match('./Ashen_Veil_Arene_4v4.html'))),
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        // Stale-while-revalidate in the background for app shell freshness.
        fetch(event.request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, response)).catch(() => {});
            }
          })
          .catch(() => {});
        return cached;
      }
      return fetch(event.request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      });
    }),
  );
});
