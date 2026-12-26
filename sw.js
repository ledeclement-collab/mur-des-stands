// Page : la copie gardée sur le téléphone s'affiche tout de suite, la version en ligne est relue derrière et sert à l'ouverture suivante.
// Une nouvelle version change ce fichier : le téléphone l'installe et l'app se recharge toute seule.
// Données (.json) : version en ligne, ou la copie si le réseau met plus de 4 s. Le chronométrage ne passe jamais par ce cache.
const V='521ba4e50a',CACHE='mds-'+V;
const SHELL=['./infos.json','./qualifs.json','./profils.json','./histo.json','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable-512.png','./apple-touch-icon.png'];
const HOME=new URL('./',self.location).pathname,PAGE='./index.html';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(async c=>{
  const r=await fetch('./index.html?v='+V,{cache:'reload'});if(!r.ok)throw new Error('page '+r.status);await c.put(PAGE,r);
  await c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))}).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('mds-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const net=(req,key)=>fetch(req,{cache:'no-cache'}).then(async r=>{if(r.ok||r.type==='opaque'){const cp=r.clone();const c=await caches.open(CACHE);await c.put(key||req,cp)}return r});
self.addEventListener('fetch',e=>{
  const req=e.request,u=new URL(req.url);
  if(req.method!=='GET')return;
  const fonts=u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com';
  if(u.origin!==location.origin&&!fonts)return;
  if(!fonts&&!u.pathname.startsWith(HOME))return;
  const sub=u.pathname.slice(HOME.length);
  if(!fonts&&(sub===''||sub==='index.html')){
    const n=net(u.href.split('#')[0],PAGE);e.waitUntil(n.catch(()=>{}));
    e.respondWith(caches.match(PAGE).then(h=>h||n));return}
  // autre app rangée dans un sous-dossier : on ne s'en mêle pas
  if(!fonts&&sub.includes('/')&&!sub.startsWith('replay/'))return;
  const key=fonts?req:u.origin+u.pathname;
  // les courses à rejouer ne changent pas : une fois téléchargées, elles sont gardées
  if(sub.startsWith('replay/')&&!sub.endsWith('index.json')){e.respondWith(caches.match(key).then(h=>h||net(req,key)));return}
  if(sub.endsWith('.json')){
    const n=net(req,key);e.waitUntil(n.catch(()=>{}));
    e.respondWith(Promise.race([n.catch(()=>null),new Promise(r=>setTimeout(r,4000,null))]).then(async r=>r||(await caches.match(key))||n));return}
  const n=net(req,key);e.waitUntil(n.catch(()=>{}));e.respondWith(caches.match(key).then(h=>h||n));
});
// Notifications envoyées par le relais : on les affiche, et un toucher ouvre l'app au bon onglet.
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){d={body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(d.title||'Mur des stands',{body:d.body||'',tag:d.tag||undefined,icon:'icon-192.png',badge:'icon-192.png',data:{url:d.url||'#live'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=new URL('./'+((e.notification.data&&e.notification.data.url)||''),self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(L=>{for(const c of L){if('focus' in c){if('navigate' in c)c.navigate(u).catch(()=>{});return c.focus()}}return clients.openWindow(u)}))});
