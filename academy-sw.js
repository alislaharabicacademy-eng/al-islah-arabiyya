/* Academy PWA: intentionally network-only. Never cache private data or login responses. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const request=event.request;
 // Do not intercept Firebase, authentication, uploads, APIs or any subresources.
 if(request.method!=='GET'||request.mode!=='navigate'||new URL(request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(request,{cache:'no-store'}).catch(()=>new Response(
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Academy · Offline</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f9f7f0;color:#102b20;font:16px system-ui}main{max-width:420px;padding:28px;text-align:center}a{display:inline-block;padding:12px 24px;background:#102b20;color:white;border-radius:10px;text-decoration:none}</style><main><h1>Al Islah Academy</h1><h2>You are offline</h2><p>Connect to the internet to securely access your academy account and latest announcements.</p><a href="/">Try again</a></main></html>',
  {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex'}})));
});
