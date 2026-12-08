const CACHE='happy-v5-webllm';
const EMO=['joy','calm','neutral','anxiety','sad','anger','tired'].map(k=>`./assets/${k}.png`);
const FILES = [
  './', './index.html', './styles.css', './app.js', './assistant.js', './assistant.css', './manifest.webmanifest', './assets/happy-mascot.png',
  ...EMO,
  './assets/cards/first.jpeg', './assets/cards/step.jpeg', './assets/cards/intent.jpeg',
  './assets/cards/shape.jpeg', './assets/cards/dreams.jpeg', './assets/cards/forward.jpeg',
  './assets/cards/victory.jpeg', './assets/cards/chapter.jpeg', './assets/cards/self.jpeg',
  './assets/cards/goodday.jpeg', './assets/cards/impressions.jpeg', './assets/cards/keeper.jpeg',
  './assets/cards/season.jpeg', './assets/cards/year.jpeg', './assets/cards/sunny.jpeg',
  './assets/cards/begin.jpeg', './assets/cards/steady.jpeg', './assets/cards/dreamscome.jpeg',
  './assets/cards/pride.jpeg', './assets/cards/story.jpeg'
];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>Promise.allSettled(FILES.map(f=>c.add(f)))));});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==CACHE && n.startsWith('happy-')).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=new URL(e.request.url);
  // Не перехватываем и не дублируем в кэше SW тяжёлые внешние файлы WebLLM/модели.
  // Их кешированием управляет сам WebLLM (Cache API / IndexedDB).
  if(url.origin!==self.location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{
    if(r && r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c)).catch(()=>{});}
    return r;
  }).catch(()=>caches.match(e.request)));
});
