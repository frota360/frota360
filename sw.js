const VERSION="frota360-pwa-89118-cadastro-por-tipo";
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
