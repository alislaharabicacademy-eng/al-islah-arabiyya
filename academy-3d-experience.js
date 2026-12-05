/* Progressive, accessible 3D story motion for the Academy homepage.
 * CSS transforms only: no WebGL dependency, no Firebase, no DOM rewrites
 * outside the decorative model and existing presentation cards.
 */
(()=>{
  'use strict';
  const scene=document.getElementById('academy3dScene');
  const camera=document.getElementById('academy3dCamera');
  const grid=document.querySelector('.hero-grid');
  if(!scene||!camera||!grid)return;

  const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobile=window.matchMedia('(max-width: 850px)');
  const hover=window.matchMedia('(hover:hover) and (pointer:fine)');
  const first=grid.firstElementChild;
  let frame=0;
  let sceneVisible=true;

  // On phones, lead with the dimensional Academy model after the heading
  // and introductory text, before the existing video and admission buttons.
  // On desktops it is the hero's right-hand art panel.
  function placeScene(){
    if(mobile.matches){
      const video=first?.querySelector('.intro-video');
      const actions=first?.querySelector('.actions');
      const anchor=video||actions;
      if(anchor && scene.nextElementSibling!==anchor)first.insertBefore(scene,anchor);
    }else if(scene.parentElement!==grid){
      grid.append(scene);
    }
  }
  placeScene();
  if(mobile.addEventListener)mobile.addEventListener('change',placeScene);
  else mobile.addListener(placeScene);

  // Background sparkle points use deterministic placement to avoid
  // random flashes and inconsistent screenshots across page visits.
  const starLayer=scene.querySelector('.academy-3d-stars');
  if(starLayer){
    const stars=[
      [10,14,3,4.3,.2],[87,17,3,6,.9],[19,38,2,4.8,1.6],
      [80,48,3,5.2,2],[13,71,4,5.7,.6],[88,79,3,4.6,1.4],
      [43,8,3,5.4,1.2],[67,12,2,4.2,.4],[27,89,3,6.2,1.7],
      [71,87,2,4.9,.5],[93,32,3,5.8,2.2],[6,54,2,4.6,1.8]
    ];
    const frag=document.createDocumentFragment();
    for(const [x,y,size,duration,delay] of stars){
      const point=document.createElement('i');
      point.style.setProperty('--sx',x+'%');
      point.style.setProperty('--sy',y+'%');
      point.style.setProperty('--ss',size+'px');
      point.style.setProperty('--sd',duration+'s');
      point.style.setProperty('--sa',(-delay)+'s');
      frag.append(point);
    }
    starLayer.append(frag);
  }

  function renderScroll(){
    frame=0;
    if(reduceMotion.matches||!sceneVisible){
      camera.style.setProperty('--scene-scroll','0px');
      return;
    }
    const rect=scene.getBoundingClientRect();
    const middle=rect.top+rect.height/2;
    const relative=(window.innerHeight*.5-middle)/Math.max(window.innerHeight,1);
    const shift=Math.max(-18,Math.min(18,relative*20));
    camera.style.setProperty('--scene-scroll',shift.toFixed(1)+'px');
    if(rect.top<window.innerHeight*.85){
      scene.dataset.bookOpen='true';
    }
  }
  function scheduleScroll(){
    if(!frame)frame=requestAnimationFrame(renderScroll);
  }
  window.addEventListener('scroll',scheduleScroll,{passive:true});
  window.addEventListener('resize',scheduleScroll,{passive:true});
  if('IntersectionObserver' in window){
    const io=new IntersectionObserver(entries=>{
      sceneVisible=entries.some(entry=>entry.isIntersecting);
      if(sceneVisible)scheduleScroll();
    },{rootMargin:'250px'});
    io.observe(scene);
  }
  scheduleScroll();

  // Gentle desktop pointer parallax. No gesture is captured; the book's
  // separate click target leaves mobile scroll native.
  function resetCamera(){
    camera.style.setProperty('--pointer-x','0deg');
    camera.style.setProperty('--pointer-y','0deg');
  }
  scene.addEventListener('pointermove',event=>{
    if(reduceMotion.matches||!hover.matches)return;
    const bounds=scene.getBoundingClientRect();
    const x=(event.clientX-bounds.left)/Math.max(bounds.width,1)-.5;
    const y=(event.clientY-bounds.top)/Math.max(bounds.height,1)-.5;
    camera.style.setProperty('--pointer-x',(x*10).toFixed(1)+'deg');
    camera.style.setProperty('--pointer-y',(-y*7).toFixed(1)+'deg');
  },{passive:true});
  scene.addEventListener('pointerleave',resetCamera,{passive:true});

  // A real button receives tap/click/keyboard activation, never pointermove
  // or pointerdown, so ordinary scrolling and pinch gestures stay native.
  const bookHit=scene.querySelector('.academy-3d-book-hit');
  const bookMotion=scene.querySelector('.academy-3d-book-motion');
  if(bookHit&&bookMotion){
    let lastHaptic=-Infinity;
    bookHit.addEventListener('click',()=>{
      if(reduceMotion.matches)return;
      bookMotion.classList.remove('academy-book-reacting');
      // Restart cleanly even if the previous spring is still settling.
      void bookMotion.offsetWidth;
      bookMotion.classList.add('academy-book-reacting');
      const now=performance.now();
      if(now-lastHaptic>=200&&typeof navigator.vibrate==='function'){
        lastHaptic=now;
        try{navigator.vibrate([12,22,10]);}catch{/* visual feedback still works */}
      }
    });
    bookMotion.addEventListener('animationend',event=>{
      if(event.target===bookMotion&&event.animationName==='academyBookTouchSpring')
        bookMotion.classList.remove('academy-book-reacting');
    });
    const resetBookMotion=()=>{if(reduceMotion.matches)bookMotion.classList.remove('academy-book-reacting');};
    if(reduceMotion.addEventListener)reduceMotion.addEventListener('change',resetBookMotion);
    else reduceMotion.addListener(resetBookMotion);
  }


  // Interactive course book; isolated from the existing course catalogue.
  if(bookHit && bookMotion){
    const viewport=scene.querySelector('.academy-3d-viewport');
    const courses=[
      ['Muallama Course','முஅல்லமா','1 Year','Foundational Islamic learning programme.','muallama'],
      ['Muballigha Course','முபல்லிகா','2 Years','Continue your journey in Islamic studies.','muballigha'],
      ['Aalima Course','ஆலிமா','3rd Year · Continuation','For eligible Muballigha graduates, subject to Academy approval.','alima']
    ];
    const style=document.createElement('style');
    style.textContent=`
      #academy3dScene .book-open-cue{position:absolute;bottom:3px;left:50%;transform:translateX(-50%);z-index:4;white-space:nowrap;color:#f4d99a;border:1px solid #cba65b88;background:#0b3427;border-radius:22px;padding:8px 13px;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
      #academy3dScene .course-book[hidden],#academy3dScene .book-open-cue[hidden]{display:none!important}
      #academy3dScene .course-book{position:absolute;inset:0;z-index:8;display:flex;flex-direction:column;justify-content:center;gap:8px;text-align:center;color:#f4d99a}
      #academy3dScene .course-book-tools{display:flex;justify-content:space-between;align-items:center;gap:5px;font-size:11px}
      #academy3dScene .course-book button{font:600 12px 'DM Sans',sans-serif;color:#f6dfaa;background:#103d30;border:1px solid #cba65b88;border-radius:8px;padding:8px 10px;cursor:pointer}
      #academy3dScene .course-book button:disabled{opacity:.42;cursor:default}
      #academy3dScene .course-book-paper{position:relative;flex:1;min-height:220px;max-height:320px;perspective:1000px;touch-action:pan-y;background:#b79a5d;border:3px solid #cba65b;border-radius:5px 12px 12px 5px;box-shadow:0 8px 0 #80643a,0 13px 25px #0008}
      #academy3dScene .course-book-leaf{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:16px 20px;background:linear-gradient(90deg,#c6b18a 0%,#f8edda 8%,#fff9e9 60%,#ead9b7);color:#153c2c;border-radius:3px 9px 9px 3px;transform-origin:left center;backface-visibility:hidden;box-shadow:inset 0 0 0 6px #e6d3ad,inset 0 0 0 7px #ad8d4e}
      #academy3dScene .course-book-leaf h3{font:700 clamp(23px,5vw,34px)/1.05 'Cormorant Garamond',Georgia,serif;color:#153c2c;margin:0}
      #academy3dScene .course-book-leaf p{font:500 13px/1.35 'DM Sans',sans-serif;color:#355044;margin:0;animation:none}
      #academy3dScene .course-book-leaf small{font:700 10px 'DM Sans',sans-serif;color:#80612d;letter-spacing:.12em}
      #academy3dScene .course-book-leaf a{display:inline-block;background:#153e30;color:#fff2d2;padding:8px 13px;border-radius:6px;font:600 12px 'DM Sans',sans-serif;text-decoration:none}
      #academy3dScene .course-book-curl{position:absolute;right:0;bottom:0;width:44px;height:44px;background:linear-gradient(135deg,#f9edcf 48%,#a88b53 50%,#fff8e7 73%);clip-path:polygon(100% 0,100% 100%,0 100%);pointer-events:none;transform-origin:bottom right;animation:academyCurl 2s ease-in-out infinite}
      #academy3dScene .course-book-cover{background:linear-gradient(120deg,#0c3023,#105239,#092319);color:#f4d99a;box-shadow:inset 0 0 0 4px #cba65b,inset 0 0 0 11px #153b2c,inset 0 0 0 12px #cba65b;z-index:4}
      #academy3dScene .course-book-cover img{width:95px;height:95px;object-fit:contain;border-radius:50%;background:transparent}
      #academy3dScene .course-book-hint{font:600 12px 'DM Sans',sans-serif;color:#f6dfaa;min-height:17px}
      #academy3dScene .course-book-hint span{display:inline-block;animation:academyHint 1.5s ease-in-out infinite}
      #academy3dScene .course-book-controls{display:flex;align-items:center;justify-content:space-between;gap:6px}
      #academy3dScene .course-book-turn{z-index:3;pointer-events:none;box-shadow:10px 8px 18px #0005,inset -18px 0 22px #8b6b3d44}
      @keyframes academyCurl{50%{transform:scale(1.25);filter:brightness(1.15)}}
      @keyframes academyHint{50%{transform:translateX(-10px)}}
      @media(prefers-reduced-motion:reduce){#academy3dScene .course-book-curl,#academy3dScene .course-book-hint span{animation:none}}
    `;
    document.head.append(style);
    const cue=document.createElement('button');cue.type='button';cue.className='book-open-cue';cue.textContent='✦ Tap to open the book';
    viewport.append(cue);
    bookHit.setAttribute('aria-label','Open the Academy course book');
    const panel=document.createElement('div');panel.className='course-book';panel.hidden=true;
    panel.setAttribute('role','region');panel.setAttribute('aria-label','Interactive course book');
    panel.innerHTML='<div class="course-book-tools"><span>THE BOOK OF KNOWLEDGE</span><button type="button" data-close>Close ×</button></div><div class="course-book-paper"><div class="course-book-leaf" data-page></div><div class="course-book-curl" aria-hidden="true"></div></div><div class="course-book-hint" aria-live="polite"></div><div class="course-book-controls"><button type="button" data-prev>← Previous</button><span data-count aria-live="polite"></span><button type="button" data-next>Next page →</button></div>';
    viewport.append(panel);
    const paper=panel.querySelector('.course-book-paper'),leaf=panel.querySelector('[data-page]'),prev=panel.querySelector('[data-prev]'),next=panel.querySelector('[data-next]'),close=panel.querySelector('[data-close]'),hint=panel.querySelector('.course-book-hint');
    let page=0,busy=false,opened=false,used=false,gesture=null,animation=null,timer=0;
    function render(){
      const [name,tamil,duration,description,id]=courses[page];
      leaf.innerHTML='<small>CHAPTER 0'+(page+1)+'</small><h3>'+name+'</h3><p lang="ta">'+tamil+'</p><small>'+duration+'</small><p>'+description+'</p><a href="courses.html?course='+id+'">View Course →</a>';
      prev.disabled=page===0;next.disabled=page===2;
      panel.querySelector('[data-count]').textContent=(page+1)+' / 3';
      hint.innerHTML=page===2?'Last page · Use Previous to revisit':used?'Swipe left or tap Next page':'<span aria-hidden="true">☜</span> Swipe left to turn the page';
      panel.querySelector('.course-book-curl').hidden=page===2;
    }
    function vibrate(){try{navigator.vibrate?.(12)}catch{}}
    function animate(el,frames,duration,done){
      if(reduceMotion.matches||!el.animate){done();return}
      animation=el.animate(frames,{duration,easing:'cubic-bezier(.3,.65,.25,1)',fill:'forwards'});
      animation.onfinish=()=>{animation=null;done()};
    }
    function open(){
      if(opened||busy)return;busy=true;
      timer=setTimeout(()=>{
        opened=true;panel.hidden=false;cue.hidden=true;camera.style.visibility='hidden';camera.setAttribute('aria-hidden','true');bookHit.tabIndex=-1;
        page=0;used=false;render();
        const cover=document.createElement('div');cover.className='course-book-leaf course-book-cover';
        cover.innerHTML='<span lang="ar">عِلْمٌ</span><img src="1_20261112_080707_0000.png" alt=""><strong>MADRASA AL ISLAHUL ARABIYA</strong>';
        paper.append(cover);
        animate(cover,[{transform:'rotateY(0deg)'},{transform:'rotateY(-105deg)',filter:'brightness(.7)'},{transform:'rotateY(-175deg)',opacity:0}],850,()=>{cover.remove();busy=false;next.focus({preventScroll:true})});
      },reduceMotion.matches?0:780);
    }
    function shut(){
      clearTimeout(timer);if(animation){animation.cancel();animation=null}
      paper.querySelectorAll('.course-book-cover,.course-book-turn').forEach(x=>x.remove());
      opened=false;busy=false;gesture=null;panel.hidden=true;cue.hidden=false;camera.style.visibility='';camera.removeAttribute('aria-hidden');bookHit.tabIndex=0;bookHit.focus({preventScroll:true});
    }
    function turn(dir){
      if(!opened||busy||page+dir<0||page+dir>2)return;
      busy=true;used=true;vibrate();
      const overlay=leaf.cloneNode(true);overlay.removeAttribute('data-page');overlay.classList.add('course-book-turn');overlay.setAttribute('aria-hidden','true');overlay.inert=true;paper.append(overlay);
      page+=dir;render();
      (page===2?prev:next).focus({preventScroll:true});
      if(dir<0)overlay.style.transformOrigin='right center';
      animate(overlay,[{transform:'rotateY(0deg) skewY(0deg)'},{transform:'rotateY('+(-dir*65)+'deg) skewY('+(-dir*3)+'deg)',filter:'brightness(.85)'},{transform:'rotateY('+(-dir*160)+'deg)',opacity:0}],650,()=>{overlay.remove();busy=false});
    }
    bookHit.addEventListener('click',open);cue.addEventListener('click',()=>bookHit.click());
    close.addEventListener('click',shut);prev.addEventListener('click',()=>turn(-1));next.addEventListener('click',()=>turn(1));
    panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();shut()}else if(e.key==='ArrowRight'){e.preventDefault();turn(1)}else if(e.key==='ArrowLeft'){e.preventDefault();turn(-1)}});
    paper.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('a,button'))return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY};});
    paper.addEventListener('pointerup',e=>{if(!gesture||gesture.id!==e.pointerId)return;const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;gesture=null;if(Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)*1.3)turn(dx<0?1:-1);else if(Math.abs(dx)<10&&Math.abs(dy)<10&&e.clientX>paper.getBoundingClientRect().right-45&&e.clientY>paper.getBoundingClientRect().bottom-45)turn(1)});
    paper.addEventListener('pointercancel',()=>{gesture=null});
  }

  // Reference-inspired dimensional card transitions, scoped to aesthetic
  // cards only. No modifications to links, forms, auth or exam results.
  function enhanceCard(card){
    if(card.dataset.academyDepthReady)return;
    card.dataset.academyDepthReady='true';
    card.classList.add('academy-depth-card');
    card.addEventListener('pointermove',event=>{
      if(!hover.matches||reduceMotion.matches)return;
      const rect=card.getBoundingClientRect();
      const x=(event.clientX-rect.left)/Math.max(rect.width,1)-.5;
      const y=(event.clientY-rect.top)/Math.max(rect.height,1)-.5;
      card.style.setProperty('--tilt-x',(-y*4).toFixed(2)+'deg');
      card.style.setProperty('--tilt-y',(x*5).toFixed(2)+'deg');
    },{passive:true});
    card.addEventListener('pointerleave',()=>{
      card.style.setProperty('--tilt-x','0deg');
      card.style.setProperty('--tilt-y','0deg');
    },{passive:true});
  }
  function enhanceCards(root=document){
    root.querySelectorAll('.course-card,.tile,.vm-panel,.about-visual').forEach(enhanceCard);
  }
  enhanceCards();
  const courseGrid=document.getElementById('homepageCourseGrid');
  if(courseGrid&&'MutationObserver' in window){
    new MutationObserver(()=>enhanceCards(courseGrid)).observe(courseGrid,{childList:true});
  }
})();
