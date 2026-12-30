const LITE_VERSION="2026-12-30r1.lite-3.11",PRO_VERSION="2026-12-30r1.pro-4.14";
const VERSION=LITE_VERSION+"+"+PRO_VERSION;
const ROOT=new URL(self.registration.scope),PREFIX="ringbench-all:"+encodeURIComponent(ROOT.pathname)+":",CACHE=PREFIX+VERSION;
const FILES=[
  "index.html","manifest.json",
  ...["index.html","lite.js","manifest.json","icon.svg","apple-touch-icon.png","icon-512.png"].map(n=>"lite/"+n),
  ...["index.html","pro.js","solid.js","solid-tables.js","manifest.json","icon.svg","apple-touch-icon.png","icon-512.png"].map(n=>"pro/"+n),
  ...["coins.js","model.js","geometry.js","constructions.js","acoustics.js","references.js","melt.js","app.js","styles.css"].map(n=>"shared/"+n)
];
const ALLOWED=new Set(FILES.map(n=>new URL(n,ROOT).href));
function editionRedirect(request){
  const u=new URL(request.url);
  if(u.origin!==ROOT.origin)return null;
  const base=ROOT.pathname.replace(/\/$/,"");
  if(u.pathname===base+"/lite"||u.pathname===base+"/pro")return new URL(u.pathname+"/"+u.search+u.hash,ROOT).href;
  return null;
}
function canonical(request){
  const u=new URL(request.url);
  if(u.origin!==ROOT.origin)return null;
  u.search="";u.hash="";
  if(u.pathname.endsWith("/"))u.pathname+="index.html";
  return ALLOWED.has(u.href)?u.href:null;
}
self.addEventListener("install",e=>e.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(FILES.map(n=>new Request(new URL(n,ROOT),{cache:"reload"})));await self.skipWaiting();})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==CACHE&&(k.startsWith(PREFIX)||k.startsWith("ringbench-lite:")||k.startsWith("ringbench-pro:")))await caches.delete(k);await self.clients.claim();for(const c of await self.clients.matchAll({type:"window"}))c.postMessage({type:"ready",version:VERSION,versions:{lite:LITE_VERSION,pro:PRO_VERSION}});})()));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET")return;const redir=editionRedirect(e.request);if(redir){e.respondWith(Response.redirect(redir,301));return;}const key=canonical(e.request);if(!key)return;
  // Every release is an atomic precached set covering both Lite and Pro together.
  e.respondWith((async()=>{const cache=await caches.open(CACHE),hit=await cache.match(key);if(hit)return hit;try{return await fetch(e.request);}catch{return new Response("Connect once to install this RingBench version.",{status:503});}})());
});
