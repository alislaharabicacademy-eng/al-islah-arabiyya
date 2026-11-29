(()=>{'use strict';
const isHome=document.body.classList.contains('aa-home');
const isMode=new URLSearchParams(location.search).get('app')==='1';
if(!isHome&&!isMode)return;
const navMarkup="<a href=\"/academy-app.html#home\" data-app-tab=\"home\"><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z\"/></svg><span>Home</span></a><a href=\"/academy-app.html#learning\" data-app-tab=\"learning\"><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 5c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7-1-10 1zm0 0v15\"/></svg><span>Learning</span></a><a href=\"/academy-app.html#notices\" data-app-tab=\"notices\"><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4\"/></svg><span>Notices</span></a><a href=\"/academy-app.html#account\" data-app-tab=\"account\"><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"7\" r=\"4\"/><path d=\"M4 21v-2a8 8 0 0 1 16 0v2\"/></svg><span>Account</span></a>";
const tabs=['home','learning','notices','account'];
const current=()=>tabs.includes(location.hash.slice(1))?location.hash.slice(1):'home';
function select(tab){document.querySelectorAll('.aa-bottom [data-app-tab]').forEach(a=>{if(a.dataset.appTab===tab)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});}
if(isHome){
 const change=()=>{const tab=current();for(const view of document.querySelectorAll('.aa-view'))view.hidden=view.id!==tab;select(tab);window.scrollTo(0,0);};
 window.addEventListener('hashchange',change);change();
 // Keep tab navigation in the same document even when Cloudflare uses extensionless URLs.
 document.querySelectorAll('.aa-bottom [data-app-tab]').forEach(a=>a.setAttribute('href','#'+a.dataset.appTab));
 const splash=document.getElementById('aa-splash');
 try{if(!sessionStorage.getItem('academy-app-splash')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){sessionStorage.setItem('academy-app-splash','1');splash.hidden=false;setTimeout(()=>{splash.hidden=true;},850);}}catch{}
 if(location.protocol==='https:'&&location.hostname==='alislaharabicacademy.pages.dev'&&'serviceWorker'in navigator)navigator.serviceWorker.register('/academy-sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});
}else{
 document.documentElement.classList.add('aa-mode');
 const nav=document.createElement('nav');nav.className='aa-bottom';nav.setAttribute('aria-label','App navigation');nav.innerHTML=navMarkup;document.body.append(nav);
 const path=location.pathname.replace(/\.html$/,'');
 select(/courses|admission/.test(path)?'learning':'account');
 const routes=new Set(['student-login','teacher-login','teacher-attendance','admin','all-courses','courses','admission','exam-results']);
 for(const a of document.querySelectorAll('a[href]')){
  const raw=a.getAttribute('href');if(!raw||raw.startsWith('#')||a.closest('.aa-bottom'))continue;
  try{const u=new URL(a.href,location.href);if(u.origin!==location.origin)continue;const page=u.pathname.split('/').pop().replace(/\.html$/,'');if(page==='index'||u.pathname==='/'){a.href='/academy-app.html';}else if(routes.has(page)&&a.target!=='_blank'){u.searchParams.set('app','1');a.href=u.href;}}catch{}
 }
}
})();