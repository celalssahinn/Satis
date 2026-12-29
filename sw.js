// İnternet varken güncel dosyayı alır, yokken kayıtlı kopyayla çalışır.
const AD='satis-v1';
const DOSYALAR=['./','index.html','shim.js','manifest.json','icon-192.png','icon-512.png','okuyucu.js','yedek-isci.js','unrar.js','unrar.wasm','zxing-reader.js','zxing_reader.wasm'];
self.addEventListener('install',e=>e.waitUntil(caches.open(AD).then(c=>c.addAll(DOSYALAR)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('satis-')&&x!==AD).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==location.origin||r.url.endsWith('.apk'))return;
  e.respondWith(fetch(r).then(y=>{if(y.ok){const k=y.clone();caches.open(AD).then(c=>c.put(r,k))}return y}).catch(()=>caches.match(r,{ignoreSearch:true}).then(y=>y||Response.error())));
});
