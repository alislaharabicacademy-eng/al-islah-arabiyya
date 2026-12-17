/* Compatibility for older cached homepages: no installation or service-worker registration. */
(()=>{const disable=()=>{for(const id of ['academy-install-panel','academy-app-access']){const el=document.getElementById(id);if(el)el.hidden=true;}document.querySelector('link[rel="manifest"][href="/academy.webmanifest"]')?.remove();};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',disable,{once:true});else disable();})();
/* Academy is website-only. Retire the old app mode without touching login or stored records. */
(()=>{
 'use strict';
 const current=new URL(location.href);
 if(current.searchParams.get('app')==='1'){
  current.searchParams.delete('app');
  history.replaceState(history.state,'',current.pathname+current.search+current.hash);
 }
 if('serviceWorker' in navigator){
  navigator.serviceWorker.getRegistrations().then(registrations=>Promise.all(registrations.filter(reg=>{
   return [reg.active,reg.waiting,reg.installing].some(worker=>worker&&new URL(worker.scriptURL).origin===location.origin&&new URL(worker.scriptURL).pathname==='/academy-sw.js');
  }).map(reg=>reg.unregister()))).catch(()=>{});
 }
})();
