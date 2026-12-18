const CACHE='__BUILD_CACHE__',ASSETS=__PRECACHE_ASSETS__;
const SHELL=new Set(ASSETS.map(p=>new URL(p,self.location.origin).pathname));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('goc-dep-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()])));
self.addEventListener('message',e=>{if(e.data==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;if(r.mode==='navigate'){e.respondWith(fetch(r).catch(()=>caches.open(CACHE).then(c=>c.match('/')).then(r=>r||Response.error())));return;}if(!SHELL.has(u.pathname))return;e.respondWith(caches.open(CACHE).then(async c=>{const cached=await c.match(r);if(cached)return cached;const response=await fetch(r);if(response.ok)await c.put(r,response.clone());return response;}));});
