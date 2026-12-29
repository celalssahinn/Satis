const AD='cesapp-2';
const DOSYALAR=['./','index.html','shim.js','okuyucu.js','yedek-isci.js','zxing-reader.js','zxing_reader.wasm','unrar.js','unrar.wasm','manifest.json','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(AD).then(c=>c.addAll(DOSYALAR)));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
// Önce internetten al (güncel sürüm), bağlantı yoksa kayıtlı kopyayı kullan.
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const k=r.clone();caches.open(AD).then(c=>c.put(e.request,k))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})))});
