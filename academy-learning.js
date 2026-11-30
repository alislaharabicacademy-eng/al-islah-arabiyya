import{collection,doc,getDocs,query,where,limit,addDoc,setDoc,updateDoc,writeBatch,serverTimestamp}from'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import{mountLiveClassAdmin}from'./academy-live-classes.js?v=100';
const kinds={library:'Digital Library',quiz:'Online Exams',live:'Live Classes',progress:'Progress Report',homework:'Homework'};
const moduleCards=[
 ['library','Digital Library','Kitabs & Study Materials','books'],
 ['quiz','Online Exams','Practice Tests & Timer','exam'],
 ['live','Live Classes','Join Your Class','video'],
 ['progress','Progress Report','Student Performance','chart'],
 ['homework','Homework','Assignments & Feedback','homework'],
 ['backup','Secure Backup','Admin Only','database']
];
const iconPaths={
 books:'<path d="M4 5h4v15H4zM10 5h4v15h-4zM16 5l4-1 4 14-4 1z"/>',
 exam:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1"/><path d="m9 13 2 2 4-4"/>',
 video:'<rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3"/>',
 chart:'<path d="M4 20v-5M9 20V11M14 20v-7M19 20V7M3 10l6-6 5 4 6-6m-4 0h4v4"/>',
 homework:'<rect x="4" y="3" width="12" height="18" rx="2"/><path d="M7 7h6M7 11h5M12 20l1-4 6-6 3 3-6 6z"/>',
 database:'<ellipse cx="11" cy="5" rx="8" ry="3"/><path d="M3 5v12c0 2 3 3 8 3M19 5v5M3 11c0 2 4 3 8 3m5 1a4 4 0 1 1-2 5m0-5h3v3"/>'
};
function moduleIcon(key){const x=e('span',undefined,'lc-module-icon');x.setAttribute('aria-hidden','true');x.innerHTML='<svg viewBox="0 0 26 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+iconPaths[key]+'</svg>';return x}
export function learningModuleMenu({admin=false,onChoose}){
 const grid=e('div',undefined,'lc-module-grid');
 for(const [key,label,desc,icon]of moduleCards){
  if(key==='backup'&&!admin)continue;
  const tile=button('',()=>onChoose(key));tile.className='lc-module-card';tile.dataset.module=key;
  tile.append(moduleIcon(icon),e('strong',label),e('small',desc));grid.append(tile);
 }
 return grid
}
const e=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const button=(text,fn)=>{const b=e('button',text);b.type='button';b.onclick=fn;return b};
const itemData=s=>s.docs.map(d=>({...d.data(),id:d.id}));
const getItems=async(db,...p)=>itemData(await getDocs(query(collection(db,...p),limit(200))));
const safeLink=v=>{try{const u=new URL(String(v));return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return''}};
const text=v=>String(v??'');
function link(v,label){const url=safeLink(v);if(!url)return null;const a=e('a',label,'lc-open');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
function input(form,label,tag,attrs={}){const l=e('label',label),x=e(tag);for(const [k,v]of Object.entries(attrs))x[k]=v;l.append(x);form.append(l);return x}
function select(form,label,items){const x=input(form,label,'select');for(const [v,t]of items)x.add(new Option(t,v));return x}
function validateQuestions(raw){
 if(!raw.trim())throw Error('Enter at least one question.');
 const out=raw.trim().split(/\n/).filter(s=>s.trim()).map(line=>{const p=line.split('|').map(x=>x.trim()),n=Number(p[5]);if(p.length!==6||p.slice(0,5).some(x=>!x||x.length>400)||!Number.isInteger(n)||n<1||n>4)throw Error('Use Question | Option A | Option B | Option C | Option D | Correct option (1–4), one line each.');return{question:p[0],options:p.slice(1,5),correct:n-1}});
 if(out.length>20)throw Error('Maximum 20 questions.');return out
}
function composer(root,{submit,teacherId='admin',status,allowed}){
 const form=e('form');const kind=select(form,'Module',Object.entries(kinds)),title=input(form,'Title','input',{required:true,maxLength:120}),body=input(form,'Instructions / notes / remarks','textarea',{rows:4,maxLength:8000}),url=input(form,'HTTPS document or class link (optional)','input',{type:'url',maxLength:1000}),due=input(form,'Due date / class date and time (local Academy time)','input',{type:'datetime-local'}),audience=input(form,'Requested class / student (for Admin review)','input',{maxLength:150}),q=input(form,'Practice MCQ: Question | A | B | C | D | correct option (1–4), one per line','textarea',{rows:5,maxLength:18000}),minutes=input(form,'Practice timer (minutes)','input',{type:'number',min:'1',max:'120',value:'15'});
 function toggle(){
  const k=kind.value;
  q.parentElement.hidden=minutes.parentElement.hidden=k!=='quiz';
  url.parentElement.hidden=!['library','live','homework'].includes(k);
  due.parentElement.hidden=!['live','homework','quiz'].includes(k);
  title.parentElement.firstChild.textContent=k==='library'?'Book name':k==='live'?'Class title':k==='quiz'?'Practice exam title':k==='homework'?'Assignment title':'Report title';
  url.parentElement.firstChild.textContent=k==='library'?'Google Drive PDF link':k==='live'?'HTTPS class meeting link':'HTTPS resource link (optional)';
 }kind.onchange=toggle;toggle();
 const b=e('button','Save draft');b.type='submit';form.append(b);
 form.onsubmit=async ev=>{ev.preventDefault();if(!allowed())return;b.disabled=true;try{const k=kind.value,clean=safeLink(url.value);if(url.value&&!clean)throw Error('Use a valid HTTPS link.');if(k==='live'&&!clean)throw Error('A meeting link is required.');if(k==='library'&&!clean&&!body.value.trim())throw Error('Enter a Google Drive link or study notes.');if(!title.value.trim())throw Error('Enter a title.');const v={teacherId,kind:k,title:title.value.trim(),body:body.value.trim(),url:clean,due:due.value,audience:audience.value.trim(),questions:k==='quiz'?validateQuestions(q.value):[],minutes:k==='quiz'?Number(minutes.value):15,status:'pending',createdAt:serverTimestamp()};await submit(v);form.reset();kind.value=k;toggle();status.textContent='Draft saved. Admin must approve and publish.'}catch(err){status.textContent='Could not save: '+err.message}finally{b.disabled=false}};
 root.append(form);return {form,setMode(k){kind.value=k;kind.parentElement.hidden=true;toggle()}}
}
function driveFileId(value){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='drive.google.com'||u.username||u.password)return '';const id=u.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]{10,200})(?:\/|$)/)?.[1]||(u.pathname==='/open'||u.pathname==='/uc'?u.searchParams.get('id'):'');return /^[A-Za-z0-9_-]{10,200}$/.test(id||'')?id:''}catch{return ''}
}
function showItem(v){const card=e('article');card.append(e('strong',kinds[v.kind]||'Learning'),e('h4',v.title||''),e('p',v.body||''));if(v.audience)card.append(e('small','Requested audience: '+v.audience));if(v.due)card.append(e('p','Date / time: '+v.due.replace('T',' ')+' IST'));const a=link(v.url,v.kind==='live'?'Join class':v.kind==='library'?'Read online':'Open resource');if(a)card.append(a);if(v.kind==='library'){const id=driveFileId(v.url);if(id){const download=link('https://drive.google.com/uc?export=download&id='+encodeURIComponent(id),'Download PDF');if(download)card.append(download)}}if(v.kind==='quiz')card.append(e('small',(v.questions||[]).length+' questions · practice only'));return card}
function responseRows(root,{db,teacherId,allowed,status,kind}){
 const mount=e('div');root.append(e('h4','Student submissions'),mount);
 const load=async()=>{if(!allowed())return;try{const rows=(await getItems(db,'learningResponses',teacherId,'items')).filter(v=>!kind||v.kind===kind);if(!allowed())return;mount.replaceChildren();for(const v of rows){const row=e('article');row.append(e('strong',v.kind==='quiz'?'Practice exam response':'Homework response'),e('small','Student record: '+v.studentId+' · Activity: '+v.itemId),e('p',v.answer));const f=input(row,'Teacher feedback','textarea',{rows:3,maxLength:2000,value:v.feedback||''});row.append(button('Save feedback',async()=>{if(!allowed())return;try{await updateDoc(doc(db,'learningResponses',teacherId,'items',v.id),{feedback:f.value.trim(),reviewedAt:serverTimestamp()});status.textContent='Feedback saved.'}catch(err){status.textContent=err.message}}));mount.append(row)}if(!rows.length)mount.textContent='No student submissions yet.'}catch(err){mount.textContent='Unable to load submissions: '+err.message}};
 root.append(button('Refresh submissions',load));return load
}
export function mountLearningTeacher({db,id,container,isCurrent}){
 const box=e('section',undefined,'learning-centre');container.append(box);const status=e('p','Prepare class resources for Admin approval.');box.append(e('h3','Learning Centre · Teacher'),status);
 composer(box,{teacherId:id,allowed:isCurrent,status,submit:async v=>{if(!isCurrent())throw Error('Session ended');await addDoc(collection(db,'learningTeacherDrafts',id,'items'),v);await load()}});
 const history=e('div');box.append(e('h4','My drafts'),history);
 async function load(){try{const rows=await getItems(db,'learningTeacherDrafts',id,'items');if(!isCurrent()||!box.isConnected)return;history.replaceChildren();for(const v of rows){const card=showItem(v);card.append(e('p','Status: '+v.status));history.append(card)}if(!rows.length)history.textContent='No drafts yet.'}catch(err){if(isCurrent())history.textContent=err.message}}
 box.append(button('Refresh drafts',load));const replies=responseRows(box,{db,teacherId:id,allowed:isCurrent,status});load();replies()
}
export function mountLearningAdmin({db,root,allow,onBackup,courseKey}){
 let students=[],teachers=[],ready=false,busy=false,version=0,mode='';
 const status=e('p','Open Learning Centre to load approved accounts.');const drafts=e('div'),history=e('div'),feedback=e('div');root.append(e('h3','Academy Learning Centre'),e('p',"AL ISLAH ARABIC ACADEMY",'lc-brand'));
 const menu=learningModuleMenu({admin:true,onChoose:openModule}),screen=e('section',undefined,'lc-module-screen'),screenTitle=e('h3'),screenDesc=e('p'),draftSection=e('section'),historySection=e('section'),feedbackSection=e('section'),backupPanel=e('section');
 screen.hidden=true;root.append(menu,screen);
 const back=button('← All modules',()=>{mode='';screen.hidden=true;menu.hidden=false;version++});back.className='lc-back';
 screen.append(back,screenTitle,screenDesc,status);
 const create=composer(screen,{status,allowed:allow,submit:async v=>{await addDoc(collection(db,'learningTeacherDrafts','admin','items'),v);await refresh()}});
 draftSection.append(e('h4','Drafts awaiting approval'),drafts);historySection.append(e('h4','Published activities'),history);feedbackSection.append(e('h4','Submissions & feedback'),feedback);
 screen.append(draftSection,historySection,feedbackSection);
 const livePanel=e('section');livePanel.hidden=true;screen.append(livePanel);const liveAdmin=mountLiveClassAdmin({db,root:livePanel,allow,courseKey});
 backupPanel.append(e('h4','Encrypted database export'),e('p','Download password-protected Academy records. This is a manual backup, not automatic cloud backup or one-click restore.'),button('Open Secure Backup',()=>{if(allow())onBackup?.()}));screen.append(backupPanel);
 const refreshButton=button('Refresh this module',refresh);screen.append(refreshButton);
 function openModule(k){
  if(!allow())return;mode=k;menu.hidden=true;screen.hidden=false;screenTitle.textContent=moduleCards.find(x=>x[0]===k)?.[1]||'Learning';
  screenDesc.textContent={library:'Add books or notes, select class / year / batch at publication. Use Google Drive PDF links.',quiz:'Create timed practice tests and review responses. These are not official examination results.',live:'Share meeting links and class timings with the selected students.',progress:'Generate a monthly attendance snapshot and publish private remarks.',homework:'Create assignments, review student submissions and save feedback.',backup:'Admin-only secure data export.'}[k]||'';
  const backup=k==='backup',live=k==='live';livePanel.hidden=!live;create.form.hidden=backup||live;draftSection.hidden=backup||live;historySection.hidden=backup||live;feedbackSection.hidden=!['quiz','homework'].includes(k);backupPanel.hidden=!backup;refreshButton.hidden=backup||live;status.hidden=backup||live;progress.hidden=k!=='progress';
  if(live){version++;ready=false;liveAdmin.refresh()}else if(!backup){create.setMode(k);refresh()}else{version++;ready=false}
  screenTitle.scrollIntoView?.({block:'nearest',behavior:'smooth'});
 }
 function audienceOptions(parent){const choices=select(parent,'Approved recipients',[['','Select class or student']]);const groups=new Map();for(const s of students){const k=JSON.stringify([s.course||'',Number(s.courseYear)||0,s.batch||'']);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(s)}for(const [key,rows]of groups){const [course,year,batch]=JSON.parse(key);choices.add(new Option([course,year?'Year '+year:'',batch,rows.length+' students'].filter(Boolean).join(' · '),'group:'+key))}for(const s of students)choices.add(new Option((s.studentName||'Student')+' · '+(s.studentCode||s.id),'id:'+s.id));return{choices,get:()=>choices.value.startsWith('group:')?(groups.get(choices.value.slice(6))||[]):students.filter(s=>'id:'+s.id===choices.value)}}
 async function publish(v,rows,teacherId){if(!allow()||!ready||busy||!rows.length||rows.length>498)throw Error('Select 1–498 approved recipients.');if(!confirm('Publish '+v.title+' to '+rows.length+' verified student account(s)?'))return;busy=true;try{const ref=doc(collection(db,'learningPublications')),batch=writeBatch(db);const {id,status:old,createdAt,...item}=v;const published={...item,teacherId,createdAt:serverTimestamp()};batch.set(ref,{...published,recipients:rows.map(s=>s.id),status:'published'});for(const s of rows)batch.set(doc(db,'learningStudentInbox',s.id,'items',ref.id),published);batch.update(doc(db,'learningTeacherDrafts',teacherId,'items',v.id),{status:'published',publicationId:ref.id});await batch.commit();status.textContent='Published to '+rows.length+' student account(s).';await refresh()}finally{busy=false}}
 async function refresh(){if(!allow()||!mode||mode==='backup')return;if(mode==='live')return liveAdmin.refresh();const token=++version;ready=false;status.textContent='Loading learning records…';try{const [s,t,h]=await Promise.all([getDocs(query(collection(db,'studentAccess'),where('enabled','==',true))),getDocs(collection(db,'teachers')),getItems(db,'learningPublications')]);if(!allow()||token!==version)return;students=itemData(s).filter(x=>!['inactive','archived','withdrawn','completed'].includes(text(x.state).toLowerCase()));teachers=itemData(t);const ids=['admin',...teachers.map(t=>t.id)];const records=await Promise.all(ids.map(async id=>({id,rows:await getItems(db,'learningTeacherDrafts',id,'items')})));if(!allow()||token!==version)return;drafts.replaceChildren();history.replaceChildren();for(const group of records)for(const v of group.rows.filter(x=>x.status==='pending'&&x.kind===mode)){const card=showItem(v);card.append(e('p','Author: '+(teachers.find(x=>x.id===group.id)?.name||'Admin')));const choice=audienceOptions(card);card.append(button('Approve and publish',async()=>{try{await publish(v,choice.get(),group.id)}catch(err){status.textContent=err.message}}),button('Reject draft',async()=>{if(!allow()||!confirm('Reject this draft?'))return;try{await updateDoc(doc(db,'learningTeacherDrafts',group.id,'items',v.id),{status:'rejected'});await refresh()}catch(err){status.textContent=err.message}}));drafts.append(card)}if(!drafts.children.length)drafts.textContent='No pending drafts.';for(const v of h.filter(x=>x.kind===mode)){const row=showItem(v);row.append(e('small',v.status+' · '+(v.recipients||[]).length+' recipients'));if(v.status==='published')row.append(button('Withdraw',async()=>{if(!allow()||!confirm('Withdraw this activity from all recipients? Existing submissions will remain.'))return;try{const batch=writeBatch(db);for(const sid of v.recipients)batch.delete(doc(db,'learningStudentInbox',sid,'items',v.id));batch.update(doc(db,'learningPublications',v.id),{status:'withdrawn'});await batch.commit();await refresh()}catch(err){status.textContent=err.message}}));history.append(row)}
 if(!history.children.length)history.textContent='No published items in this module.';feedback.replaceChildren();const teacher=select(feedback,'Choose reviewer',[['admin','Admin'],...teachers.map(t=>[t.id,t.name||t.id])]);const area=e('div');feedback.append(area);feedback.append(button('Load responses',()=>{area.replaceChildren();responseRows(area,{db,teacherId:teacher.value,allowed:allow,status,kind:mode})()}));ready=true;status.textContent=students.length+' approved student accounts available.'}catch(err){status.textContent='Unable to load: '+err.message}}
 // Admin-only actual attendance snapshot, sent to one approved account.
 const progress=e('article');progress.append(e('h4','Student progress · Attendance snapshot'),e('p','Select a month and student. Counts use saved class attendance records only. Fee ledger and official exam results stay in their existing private dashboard.'));
 const student=select(progress,'Student',[['','Select student']]),month=input(progress,'Month','input',{type:'month',value:new Date().toISOString().slice(0,7)}),remarks=input(progress,'Teacher / Admin remarks','textarea',{rows:3,maxLength:2000});
 progress.append(button('Load student list',()=>{student.replaceChildren(new Option('Select student',''));for(const s of students)student.add(new Option((s.studentName||'Student')+' · '+(s.studentCode||s.id),s.id))}));
 progress.append(button('Generate & publish progress',async()=>{if(!allow()||!ready||busy)return;const s=students.find(x=>x.id===student.value);if(!s||!/^\d{4}-\d{2}$/.test(month.value)){status.textContent='Select student and month.';return}if(!confirm('Send private monthly attendance summary to '+(s.studentName||'this student')+'?'))return;busy=true;try{const counts={present:0,absent:0,leave:0};const start=month.value+'-01',end=month.value+'-31';for(const t of teachers){const days=await getDocs(query(collection(db,'teacherAttendance',t.id,'days'),where('date','>=',start),where('date','<=',end)));for(const d of days.docs)for(const rec of Object.values(d.data().subjects||{})){const v=rec.students?.[s.studentId||s.id]?.status;if(Object.hasOwn(counts,v))counts[v]++}}const ref=doc(collection(db,'learningPublications')),batch=writeBatch(db);const data={teacherId:'admin',kind:'progress',title:'Progress · '+month.value,body:'Recorded subject sessions: '+(counts.present+counts.absent+counts.leave)+'\nPresent: '+counts.present+'\nAbsent: '+counts.absent+'\nLeave: '+counts.leave+'\nRemarks: '+remarks.value.trim(),url:'',due:'',audience:'',questions:[],minutes:15,createdAt:serverTimestamp()};batch.set(ref,{...data,recipients:[s.id],status:'published'});batch.set(doc(db,'learningStudentInbox',s.id,'items',ref.id),data);await batch.commit();status.textContent='Progress report published.';await refresh()}catch(err){status.textContent='Progress failed: '+err.message}finally{busy=false}}));screen.append(progress);progress.hidden=true;
 return{refresh}
}
export function mountLearningStudent({db,id,container,isCurrent,access,resultCount}){
 const box=e('section',undefined,'learning-centre'),tabs=e('div',undefined,'lc-grid'),content=e('div'),status=e('p','Loading learning activities…');box.append(e('h3','My Learning Centre'),tabs,status,content);container.prepend(box);let rows=[],mode='library',renderVersion=0;const tabButtons={};
 const alive=()=>isCurrent()&&box.isConnected;
 for(const [k,name]of Object.entries(kinds)){const b=button(name,()=>{mode=k;draw()});b.className='lc-tile';tabButtons[k]=b;tabs.append(b)}
 async function submit(v,answer){if(!alive())throw Error('Session ended');await setDoc(doc(db,'learningResponses',v.teacherId,'items',id+'__'+v.id),{studentId:id,itemId:v.id,kind:v.kind,answer,createdAt:serverTimestamp()});status.textContent='Submitted successfully.';await draw()}
 async function draw(){const token=++renderVersion;for(const [k,b]of Object.entries(tabButtons))b.setAttribute('aria-pressed',String(mode===k));content.replaceChildren();if(mode==='progress')content.append(e('p','Official published exam results: '+resultCount+'. View the existing private exam and fee sections below for marks and payments.'));
 if(mode==='live')content.append(e('p','New course-wide live class links appear in the Live Classes section above. Previously published links appear here.'));
 const items=rows.filter(x=>x.kind===mode);if(!items.length)content.append(e('p','No '+kinds[mode].toLowerCase()+' published yet.'));
 for(const v of items){if(!alive()||token!==renderVersion)return;const card=showItem(v);content.append(card);if(!['quiz','homework'].includes(v.kind))continue;
 let responses;try{responses=await getDocs(query(collection(db,'learningResponses',v.teacherId,'items'),where('studentId','==',id),where('itemId','==',v.id),limit(1)))}catch(err){card.append(e('p','Response status unavailable: '+err.message));continue}if(!alive()||token!==renderVersion)return;
 if(!responses.empty){const r=responses.docs[0].data();card.append(e('p','Submitted: '+r.answer),e('p','Feedback: '+(r.feedback||'Awaiting review')));continue}
 if(v.kind==='homework'){const answer=input(card,'Your written answer','textarea',{rows:4,maxLength:8000});const b=button('Submit homework',async()=>{if(!answer.value.trim())return; if(!confirm('Submit this answer? You cannot overwrite a submitted answer.'))return;b.disabled=true;try{await submit(v,answer.value.trim())}catch(err){status.textContent=err.message;b.disabled=false}});card.append(b)}
 else{const questions=Array.isArray(v.questions)?v.questions:[];if(!questions.length)continue;const start=button('Start practice exam',()=>{start.remove();const timer=e('p');card.append(timer);const form=e('div');card.append(form);const chosen=Array(questions.length).fill(-1);questions.forEach((q,i)=>{const p=e('article');p.append(e('strong',(i+1)+'. '+q.question));(q.options||[]).forEach((opt,j)=>{const l=e('label',undefined,'lc-choice'),r=e('input');r.type='radio';r.name='quiz-'+v.id+'-'+i;r.onchange=()=>{chosen[i]=j};l.append(r,e('span',opt));p.append(l)});form.append(p)});let finished=false;const end=Date.now()+Math.max(1,Number(v.minutes)||15)*60000;const finish=async()=>{if(finished||!alive())return;finished=true;clearInterval(tick);for(const r of form.querySelectorAll('input'))r.disabled=true;send.disabled=true;const points=questions.reduce((n,q,i)=>n+(chosen[i]===q.correct?1:0),0);const answer='Practice score: '+points+'/'+questions.length+' (self-assessed; not official marks)\n'+chosen.map((x,i)=>(i+1)+': '+(x<0?'Unanswered':String(x+1))).join('\n');try{await submit(v,answer)}catch(err){status.textContent='Practice not saved: '+err.message;finished=false;send.disabled=false}};const send=button('Finish practice exam',finish);card.append(send);const tick=setInterval(()=>{if(!alive()||!card.isConnected){clearInterval(tick);return}const remaining=Math.max(0,Math.ceil((end-Date.now())/1000));timer.textContent='Practice time: '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');if(!remaining)finish()},1000);});card.append(start)}
 }}
 async function load(){try{const data=await getItems(db,'learningStudentInbox',id,'items');if(!alive())return;rows=data;status.textContent='Your private learning activities';await draw()}catch(err){if(alive())status.textContent='Learning Centre unavailable: '+err.message}}
 box.append(button('Refresh Learning Centre',load));load()
}