(()=>{'use strict';
 const root=document.querySelector('.course-explorer-page main,.course-detail-page main');
 if(!root||!('IntersectionObserver'in window)||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const seen=new WeakSet();
 const io=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;entry.target.classList.add('ce-enter');io.unobserve(entry.target);}}, {threshold:.08});
 function observe(){root.querySelectorAll('.explorer-card,.detail-hero,.detail-section').forEach((el,i)=>{if(seen.has(el))return;seen.add(el);el.style.setProperty('--ce-delay',Math.min(i%4*45,135)+'ms');io.observe(el);});}
 observe();
 if('MutationObserver'in window)new MutationObserver(observe).observe(root,{childList:true,subtree:true});
})();