// Network-first shell; never cache Firebase requests, credentials or user documents.
const CACHE='arslan-pro-shell-20261227-v1';
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png']))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('arslan-pro-shell-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{const req=event.request,u=new URL(req.url);if(req.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;if(req.mode==='navigate'){event.respondWith(fetch(req).then(response=>{if(response.ok)caches.open(CACHE).then(c=>c.put('./',response.clone()));return response;}).catch(()=>caches.match('./')));}});
