// 한 번 열어 본 뒤에는 인터넷이 없어도 쓸 수 있게 파일을 보관합니다.
// 온라인일 때는 항상 새 파일을 먼저 받아 오고, 실패하면 보관해 둔 파일을 씁니다.
const CACHE = 'danokong-2';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'words.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  // 구간 요청(오디오 태그가 직접 보내는 요청)은 건드리지 않습니다. 음성은 앱이 통째로 받아 보관합니다.
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin || req.headers.has('range')) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) =>
      hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
