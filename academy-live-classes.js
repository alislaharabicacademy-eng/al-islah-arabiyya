import{collection,doc,getDocs,query,limit,orderBy,onSnapshot,writeBatch,serverTimestamp}from'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import{academyCourseLabel,validAcademyCourseId}from'./academy-course-catalog-core.js';
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x};
const btn=(txt,fn)=>{const x=el('button',txt);x.type='button';x.onclick=fn;return x};
const rows=s=>s.docs.map(d=>({...d.data(),id:d.id}));
const norm=v=>String(v??'').trim().toLowerCase();
export function liveCourseList(records){
 return records.filter(r=>validAcademyCourseId(r.id)&&academyCourseLabel(r.name)).map(r=>({id:r.id,name:academyCourseLabel(r.name),published:r.published===true})).sort((a,b)=>a.name.localeCompare(b.name));
}
export function liveRecipients({courseId,courses,students,teachers,studentAccess,teacherAccess,courseKey}){
 const ids=new Set(courses.map(c=>c.id)),labels=new Map(courses.map(c=>[norm(c.name),c.id]));
 const key=v=>{const raw=norm(v);return ids.has(raw)?raw:labels.get(raw)||courseKey(v)};
 const active=r=>!['inactive','archived','withdrawn','completed','rejected','deleted','suspended'].includes(norm(r.state))&&!['archived','deleted','inactive'].includes(norm(r.recordStatus));
 const grants=new Map(studentAccess.filter(r=>r.enabled===true&&r.email).map(r=>[r.id,r]));
 const teacherGrants=new Map(teacherAccess.filter(r=>r.email).map(r=>[r.id,r]));
 const studentRows=students.filter(r=>active(r)&&key(r.course)===courseId);
 const teacherRows=teachers.filter(r=>active(r)&&Array.isArray(r.assignments)&&r.assignments.some(x=>key(x.course)===courseId));
 return {students:studentRows,teachers:teacherRows,approvedStudents:studentRows.filter(r=>grants.has(r.id)).length,approvedTeachers:teacherRows.filter(r=>teacherGrants.has(r.id)).length}
}
export function safeLiveMeetingLink(value){
 try{const u=new URL(String(value).trim());return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=1000?u.href:''}catch{return ''}
}
function field(root,label,tag,attrs={}){const l=el('label',label),x=el(tag);for(const [k,v] of Object.entries(attrs))x[k]=v;l.append(x);root.append(l);return x}
function showClass(v){const box=el('article');box.append(el('strong',v.courseName||v.title||'Live class'),el('p','Class time: '+String(v.due||'').replace('T',' ')+' IST'));if(v.body)box.append(el('p',v.body));const url=safeLiveMeetingLink(v.url);if(url){const a=el('a','Join Class →','lc-open');a.href=url;a.target='_blank';a.rel='noopener noreferrer';box.append(a)}return box}
export function mountLiveClassAdmin({db,root,allow,courseKey}){
 const status=el('p','Select a course to load its assigned members.');status.setAttribute('role','status');
 root.append(el('h4','Publish a live class'),el('p','Choose any Academy course. The class link is delivered to its currently enrolled students and assigned teachers. Login approval is still required.'),status);
 const form=el('form'),course=field(form,'Class title / Course','select',{required:true}),notes=field(form,'Instructions / notes (optional)','textarea',{maxLength:8000,rows:3}),meeting=field(form,'Class meeting link (HTTPS)','input',{required:true,type:'url',maxLength:1000}),due=field(form,'Class date and time (IST)','input',{required:true,type:'datetime-local'}),audience=el('p');audience.setAttribute('aria-live','polite');
 const publish=el('button','Publish to students & teachers');publish.type='submit';publish.disabled=true;form.append(audience,publish);root.append(form);
 const history=el('div');root.append(el('h4','Published live classes'),history,btn('Refresh courses & recipients',refresh));
 let data=null,busy=false,version=0;
 const selection=()=>data&&course.value?liveRecipients({...data,courseId:course.value,courseKey}):null;
 function counts(){const r=selection();publish.disabled=busy||!r||!r.students.length&&!r.teachers.length;audience.textContent=r?'Students: '+r.students.length+' ('+r.approvedStudents+' login approved) · Teachers: '+r.teachers.length+' ('+r.approvedTeachers+' login approved). All years/batches in this course. Accounts not yet approved can access after approval.':'Select a course.'}
 course.onchange=counts;
 async function directory(){
  const [c,s,t,sa,ta]=await Promise.all(['courses','students','teachers','studentAccess','teacherAccess'].map(n=>getDocs(collection(db,n))));
  return{courses:liveCourseList(rows(c)),students:rows(s),teachers:rows(t),studentAccess:rows(sa),teacherAccess:rows(ta)}
 }
 async function refresh(){
  if(!allow())return;const token=++version,prior=course.value;data=null;publish.disabled=true;status.textContent='Loading live Academy courses and members…';
  try{const [d,h]=await Promise.all([directory(),getDocs(query(collection(db,'liveClassSchedules'),orderBy('createdAt','desc'),limit(100)))]);if(!allow()||token!==version)return;
   data=d;course.replaceChildren(new Option('Select course',''));for(const c of data.courses)course.add(new Option(c.name+(c.published?'':' · internal / unpublished'),c.id));if(data.courses.some(x=>x.id===prior))course.value=prior;counts();
   history.replaceChildren();for(const v of rows(h)){const box=showClass(v);box.append(el('p',(v.status||'published')+' · '+(v.studentIds||[]).length+' students · '+(v.teacherIds||[]).length+' teachers'));if(v.status==='published')box.append(btn('Withdraw class',async()=>{if(!allow()||busy||!confirm('Withdraw this class link from all recipients?'))return;busy=true;counts();try{const batch=writeBatch(db);for(const sid of v.studentIds||[])batch.delete(doc(db,'liveClassStudentInbox',sid,'items',v.id));for(const tid of v.teacherIds||[])batch.delete(doc(db,'liveClassTeacherInbox',tid,'items',v.id));batch.update(doc(db,'liveClassSchedules',v.id),{status:'withdrawn',withdrawnAt:serverTimestamp()});await batch.commit();await refresh();status.textContent='Class withdrawn.'}catch(err){status.textContent='Withdrawal failed: '+err.message}finally{busy=false;counts()}}));history.append(box)}if(!history.children.length)history.textContent='No live classes published yet.';status.textContent=data.courses.length+' Academy courses available.';
  }catch(err){if(token===version){data=null;counts();status.textContent='Unable to load live classes: '+err.message}}
 }
 form.onsubmit=async ev=>{ev.preventDefault();if(!allow()||busy||!data)return;const selected=course.value,url=safeLiveMeetingLink(meeting.value),when=due.value,body=notes.value.trim();if(!selected||!url||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)){status.textContent='Select a course, valid HTTPS link and class date/time.';return}
  busy=true;counts();try{
   // Re-read the latest Academy roster, never trust a stale UI count.
   const d=await directory();if(!allow())throw Error('Admin session ended.');const c=d.courses.find(x=>x.id===selected);if(!c)throw Error('Selected course no longer exists.');
   const r=liveRecipients({...d,courseId:selected,courseKey});const studentIds=[...new Set(r.students.map(x=>x.id))],teacherIds=[...new Set(r.teachers.map(x=>x.id))],total=studentIds.length+teacherIds.length;
   if(!total)throw Error('No enrolled students or assigned teachers in this course.');
   if(total>499)throw Error('This class exceeds the 499-recipient atomic publish limit. No partial publication was made.');
   if(!confirm('Publish '+c.name+' live class to '+studentIds.length+' students and '+teacherIds.length+' teachers?'))return;
   if(!allow())throw Error('Admin session ended.');
   const ref=doc(collection(db,'liveClassSchedules')),batch=writeBatch(db),v={courseId:c.id,courseName:c.name,title:c.name,body,url,due:when,createdAt:serverTimestamp()};
   batch.set(ref,{...v,studentIds,teacherIds,status:'published'});
   for(const sid of studentIds)batch.set(doc(db,'liveClassStudentInbox',sid,'items',ref.id),v);
   for(const tid of teacherIds)batch.set(doc(db,'liveClassTeacherInbox',tid,'items',ref.id),v);
   await batch.commit();meeting.value='';notes.value='';due.value='';await refresh();status.textContent='Published to '+studentIds.length+' students and '+teacherIds.length+' teachers. Approved accounts receive the link in their dashboard.';
  }catch(err){status.textContent='Publish failed: '+err.message}finally{busy=false;counts()}
 };
 return{refresh}
}
export function mountLiveClassInbox({db,id,kind,container,isCurrent}){
 const box=el('section',undefined,'learning-centre'),list=el('div');box.append(el('h3','Live Classes · Join Class'),list);container.prepend(box);list.textContent='Loading your live classes…';
 let closed=false,observer,unsubscribe=()=>{};
 const stop=()=>{if(closed)return;closed=true;observer?.disconnect();unsubscribe()};
 const alive=()=>!closed&&isCurrent()&&box.isConnected;
 const q=query(collection(db,kind==='teacher'?'liveClassTeacherInbox':'liveClassStudentInbox',id,'items'),orderBy('createdAt','desc'),limit(50));
 unsubscribe=onSnapshot(q,snap=>{if(!alive()){stop();return}list.replaceChildren();const items=rows(snap);if(!items.length)list.textContent='No live class links published for you yet.';else for(const v of items)list.append(showClass(v))},()=>{if(alive())list.textContent='Live classes unavailable. Refresh after signing in again.';else stop()});
 if('MutationObserver'in window){observer=new MutationObserver(()=>{if(!alive())stop()});observer.observe(document.body,{childList:true,subtree:true})}
 return stop
}
