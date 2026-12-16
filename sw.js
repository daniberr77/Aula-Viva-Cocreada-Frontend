// Service worker de Aula Viva Co-creada.
// Guarda la interfaz (HTML, CSS, JS, ícono) para que la app abra rápido y
// se pueda instalar en el celular. Los datos del backend NUNCA se guardan
// aquí: van siempre a la red, con su token.
const VERSION = 'aula-viva-v3';
const ARCHIVOS = ['./', 'index.html', 'styles.css', 'config.js', 'api.js', 'realtime.js', 'app.js', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Red primero (para recibir siempre la última versión) y, sin conexión, la copia guardada.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // En producción la API y los archivos subidos comparten dominio con la app: van siempre a la red.
  if (/^\/(api|socket\.io|uploads)\//.test(url.pathname)) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copia = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copia));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))),
  );
});
