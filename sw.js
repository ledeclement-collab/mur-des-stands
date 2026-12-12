// Page : toujours la version en ligne quand il y a du réseau, la copie seulement hors connexion.
// Les flux de chronométrage ne passent jamais par ce cache.
const CACHE='mds-7b33da6cb9';
const SHELL=['./','./index.html','./infos.json','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('mds-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
function fresh(req){return fetch(req,{cache:'no-store'}).then(r=>{if(r.ok){const cp=r.clone();caches.open(CACHE).then(c=>c.put(req,cp))}return r})}
self.addEventListener('fetch',e=>{
  const req=e.request,u=new URL(req.url);
  if(req.method!=='GET')return;
  const fonts=u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com';
  if(u.origin!==location.origin&&!fonts)return;
  const page=req.mode==='navigate'||u.pathname.endsWith('/')||u.pathname.endsWith('.html');
  const data=u.pathname.endsWith('.json')||u.pathname.endsWith('.js');
  if(page||data){e.respondWith(fresh(req).catch(()=>caches.match(req).then(h=>h||caches.match('./index.html'))));return}
  e.respondWith(caches.open(CACHE).then(async c=>{const hit=await c.match(req);const net=fetch(req,{cache:'no-cache'}).then(r=>{if(r.ok||r.type==='opaque')c.put(req,r.clone());return r}).catch(()=>hit);return hit||net}));
});
// Notifications envoyées par le relais : on les affiche, et un toucher ouvre l'app au bon onglet.
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){d={body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(d.title||'Mur des stands',{body:d.body||'',tag:d.tag||undefined,icon:'icon-192.png',badge:'icon-192.png',data:{url:d.url||'#live'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=new URL('./'+((e.notification.data&&e.notification.data.url)||''),self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(L=>{for(const c of L){if('focus' in c){if('navigate' in c)c.navigate(u).catch(()=>{});return c.focus()}}return clients.openWindow(u)}))});
