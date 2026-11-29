(()=>{'use strict';
 const button=document.getElementById('academy-install-button');
 const panel=document.getElementById('academy-install-panel');
 const guide=document.getElementById('academy-install-guide');
 const quick=document.getElementById('academy-app-access');
 if(!button||!panel||!guide||!quick)return;
 let promptEvent=null;
 const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const sync=()=>{panel.hidden=standalone();quick.hidden=!standalone();};
 sync();
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;button.textContent='Install Free App';});
 window.addEventListener('appinstalled',()=>{promptEvent=null;panel.hidden=true;quick.hidden=false;guide.hidden=true;});
 const media=window.matchMedia('(display-mode: standalone)');if(media.addEventListener)media.addEventListener('change',sync);
 button.addEventListener('click',async()=>{
  if(standalone())return;
  if(promptEvent){const event=promptEvent;promptEvent=null;try{await event.prompt();const choice=await event.userChoice;if(choice?.outcome==='accepted'){guide.hidden=true;return;}}catch{}}
  guide.hidden=!guide.hidden;
  button.setAttribute('aria-expanded',String(!guide.hidden));
 });
 // Register only on the official HTTPS production origin. No paid backend or SDK.
 if(location.protocol==='https:'&&location.hostname==='alislaharabicacademy.pages.dev'&&'serviceWorker' in navigator){
  navigator.serviceWorker.register('/academy-sw.js',{scope:'/',updateViaCache:'none'}).catch(error=>console.warn('Academy app registration unavailable:',error));
 }
})();