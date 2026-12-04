const V = 'pu-v3';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'mp/pose.js', 'mp/pose_web.binarypb', 'mp/pose_solution_packed_assets.data', 'mp/pose_solution_packed_assets_loader.js', 'mp/pose_solution_simd_wasm_bin.js', 'mp/pose_solution_simd_wasm_bin.wasm', 'mp/pose_solution_simd_wasm_bin.data', 'mp/pose_solution_wasm_bin.js', 'mp/pose_solution_wasm_bin.wasm', 'mp/pose_landmark_full.tflite', 'mp/pose_landmark_lite.tflite'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url); if (u.origin !== location.origin) return;
  // pages: network first so updates arrive; everything else: cache first
  const isPage = e.request.mode === 'navigate' || u.pathname.endsWith('index.html');
  e.respondWith(isPage ? fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
    : caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
