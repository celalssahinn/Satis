// İlk açılıştan sonra internetsiz de çalışır; internet varken her zaman yeni sürümü alır.
const AD='cesapp-1', DOSYALAR=["./", "index.html", "shim.js", "okuyucu.js", "yedek-isci.js", "manifest.json", "icon-192.png", "icon-512.png", "lib/zxing-reader.js", "lib/unrar.wasm", "lib/zxing_reader.wasm", "lib/LICENSES.txt", "lib/unrar.js"];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(AD).then(c=>c.addAll(DOSYALAR)))});
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const k=r.clone();caches.open(AD).then(c=>c.put(e.request,k))}return r})
    .catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
