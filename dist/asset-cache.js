// Pages replaces this value with the deployed commit SHA.
const revision='development';
const scope=new URL(self.registration.scope);
const prefix='alder-inlet-assets:'+scope.pathname+':';
const cacheName=prefix+revision;

self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const versions=await caches.keys();
    await Promise.all(versions.filter(name=>name.startsWith(prefix)&&name!==cacheName).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});

function assetRequest(request){
  if(request.method!=='GET'||request.headers.has('Range')||request.cache==='no-store')return false;
  const url=new URL(request.url);
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return false;
  const path=url.pathname.slice(scope.pathname.length);
  return /^(assets\/.*\.(?:webp|jpe?g|png)$|coast\/vendor\/.*\.(?:m?js|wasm)$|three\.mjs$)/i.test(path);
}

self.addEventListener('fetch',event=>{
  const {request}=event;
  if(!assetRequest(request))return;

  // Serve a cached response immediately and keep cache writes outside the
  // response path. If the browser denies storage, the network still works.
  const cache=caches.open(cacheName).catch(()=>null);
  const cached=cache.then(store=>store?.match(request)).catch(()=>undefined);
  let write;
  const response=cached.then(async hit=>{
    if(hit)return hit;
    const result=await fetch(request);
    if(result.status===200&&!result.redirected&&result.type==='basic'){
      const copy=result.clone();
      write=cache.then(store=>store?.put(request,copy)).catch(()=>{});
    }
    return result;
  });
  event.respondWith(response);
  event.waitUntil(response.then(()=>write).catch(()=>{}));
});
