const CACHE='__BUILD_CACHE__', ASSETS=__PRECACHE_ASSETS__;
const VISION_CACHE='__VISION_CACHE__', VISION_ASSETS=__VISION_ASSETS__;
const SHELL=new Set(ASSETS.map(p=>new URL(p,self.location.origin).pathname));
const MODELS=new Set(VISION_ASSETS);
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('goc-dep-')&&k!==CACHE&&k!==VISION_CACHE).map(k=>caches.delete(k)))),self.clients.claim()])));
self.addEventListener('message',e=>{if(e.data==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;
 if(r.mode==='navigate'){e.respondWith(fetch(r).catch(()=>caches.open(CACHE).then(c=>c.match('/')).then(r=>r||Response.error())));return;}
 const model=MODELS.has(u.pathname);
 if(!model&&!SHELL.has(u.pathname))return;
 e.respondWith(caches.open(model?VISION_CACHE:CACHE).then(async c=>{
  const key=model?u.pathname:r;
  const cached=await c.match(key);if(cached)return cached;
  const response=await fetch(r);if(response.ok)await c.put(key,response.clone());return response;
 }));
});
