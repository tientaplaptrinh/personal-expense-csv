import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

// Only ship the static UI and bundled samples. User data stays in IndexedDB.
const files = [
  'index.html',
  'manifest.webmanifest',
  'wallet.svg',
  'wallet-192.png',
  'wallet-512.png',
];
for (const dir of ['assets', 'samples']) {
  for (const file of readdirSync('dist/' + dir).sort()) files.push(dir + '/' + file);
}
const hash = createHash('sha256');
for (const file of files) hash.update(file).update(readFileSync('dist/' + file));
const version = hash.digest('hex').slice(0, 16);
writeFileSync(
  'dist/sw.js',
  `
const prefix='sochitieu:'+self.registration.scope+':';
const name=prefix+'${version}';
const assets=${JSON.stringify(files)}.map(file=>new URL(file,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(name);
  await cache.addAll(assets.map(url=>new Request(url,{cache:'reload'})));
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(prefix) && key!==name) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET') return;
  const url=new URL(e.request.url);
  url.search='';
  const key=url.href===self.registration.scope?assets[0]:url.href;
  if(!assets.includes(key)) return;
  e.respondWith(caches.open(name).then(cache=>cache.match(key)).then(hit=>hit || fetch(e.request)));
});
`,
);
