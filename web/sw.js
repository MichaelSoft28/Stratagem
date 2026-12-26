// Keeps a copy of the app on the device, so it opens fast and works offline.
// BUILD is filled in when the site is published, so every release replaces the old copy in one go.
const BUILD = '__BUILD__', CACHE = 'stratagem-' + BUILD;
const FILES = [
  './',
  'app.js',
  'boot.js',
  'coach.js',
  'fonts/albert-sans-latin-400-normal.woff2',
  'fonts/albert-sans-latin-500-normal.woff2',
  'fonts/albert-sans-latin-600-normal.woff2',
  'fonts/bodoni-moda-latin-400-normal.woff2',
  'fonts/bodoni-moda-latin-500-normal.woff2',
  'fonts/italiana-latin-400-normal.woff2',
  'fonts/marcellus-latin-400-normal.woff2',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable.png',
  'icon.png',
  'manifest.webmanifest',
  'pieces.js',
  'sample.json',
  'scene.js',
  'store.js',
  'tidy.js',
  'uci.js',
  'vendor/chess/chess.js',
  'vendor/stockfish/stockfish-19-lite-single.js',
  'vendor/stockfish/stockfish-19-lite-single.wasm',
  'vendor/three/jsm/postprocessing/EffectComposer.js',
  'vendor/three/jsm/postprocessing/MaskPass.js',
  'vendor/three/jsm/postprocessing/OutputPass.js',
  'vendor/three/jsm/postprocessing/Pass.js',
  'vendor/three/jsm/postprocessing/RenderPass.js',
  'vendor/three/jsm/postprocessing/ShaderPass.js',
  'vendor/three/jsm/postprocessing/UnrealBloomPass.js',
  'vendor/three/jsm/shaders/CopyShader.js',
  'vendor/three/jsm/shaders/LuminosityHighPassShader.js',
  'vendor/three/jsm/shaders/OutputShader.js',
  'vendor/three/three.module.js',
];
addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('stratagem-') && k !== CACHE).map((k) => caches.delete(k))))));
addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // chess.com is never cached
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
