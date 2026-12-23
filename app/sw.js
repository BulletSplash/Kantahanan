const prefix='kanta-'+self.registration.scope+'-', cacheName=prefix+'v54'
self.oninstall=e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(['./','index.html','core.js','genres.js','pitch-worklet.js','voice.js','midi-synth.js','tv.js','demo.wav','manifest.webmanifest','192.png','192.png?v=3','512.png','kofi.png'])))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cacheName).map(k=>caches.delete(k)))))
self.onfetch=e=>{
  if(e.request.method==='GET')e.respondWith(caches.open(cacheName).then(async c=>(await c.match(e.request))||fetch(e.request)))
}
