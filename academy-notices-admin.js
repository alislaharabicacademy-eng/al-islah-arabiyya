import{collection,getDocs,doc,writeBatch,serverTimestamp}from'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import{pronunciationGroupKey,verifiedArabicEnrollment}from'./academy-course-catalog-core.js';
export function initAcademyNotices({db,allow,courseKey,courseYearOf,usesCourseBatches=()=>true}){
 const $=id=>document.getElementById(id);let kind='student',students=[],teachers=[],groups=new Map(),history=[],ready=false,version=0,busy=false,courseNames=new Map();
 const data=async name=>(await getDocs(collection(db,name))).docs.map(d=>({id:d.id,...d.data(),_id:d.id}));
 const elem=(tag,txt)=>{const e=document.createElement(tag);e.textContent=txt;return e};
 const setCount=(id,v)=>{$('overview-count-'+id).textContent=String(v)};
 const eligible=s=>!['inactive','completed','archived','rejected','withdrawn'].includes(String(s.state||'').toLowerCase())&&s.recordStatus!=='archived';
 const groupedCourse=value=>{const alias=pronunciationGroupKey(value,courseNames);return alias==='arabic-pronunciation'?alias:courseKey(value)};
 const key=s=>{const course=groupedCourse(s.course);return JSON.stringify([course,courseYearOf({...s,course}),String(s.batch||'')])};
 const memberships=s=>{const e=verifiedArabicEnrollment(s,courseNames);return e?[s,{...s,course:e.course,courseYear:e.courseYear,batch:e.batch}]:[s]};
 const chosen=()=>{const val=$('notice-audience').value;if(!ready||!val)return [];const list=kind==='student'?students.filter(eligible):teachers;if(val==='all')return list;if(val.startsWith('group:'))return list.filter(s=>memberships(s).some(m=>key(m)===val.slice(6)));return list.filter(s=>s._id===val.slice(3))};
 function counts(){ $('notice-recipient-count').textContent=ready?chosen().length+' recipient(s) at publication':'Loading recipients…';$('notice-publish').disabled=!ready||busy||!chosen().length }
 function fill(){const select=$('notice-audience'),prev=select.value;select.replaceChildren();const option=(value,label)=>{const e=elem('option',label);e.value=value;select.append(e)};option('','Select audience');option('all',kind==='student'?'All active students':'All teachers');if(kind==='student'){for(const [k,g] of groups)option('group:'+k,g.label+' ('+g.active+')');for(const s of students.filter(eligible))option('id:'+s._id,(s.name||'Student')+' · '+(s.studentCode||s._id));}else for(const t of teachers)option('id:'+t._id,t.name||'Teacher');if([...select.options].some(o=>o.value===prev))select.value=prev;counts()}
 function mode(k){kind=k;$('notice-student').setAttribute('aria-pressed',String(k==='student'));$('notice-teacher').setAttribute('aria-pressed',String(k==='teacher'));$('notice-audience').value='';fill()}
 $('notice-student').onclick=()=>mode('student');$('notice-teacher').onclick=()=>mode('teacher');$('notice-audience').onchange=counts;
 function renderHistory(){const root=$('notice-history');root.replaceChildren();for(const n of history.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0))){const row=elem('div','');row.className='notice-history-item';row.append(elem('strong',n.title||'Notice'),elem('p',[n.kind,n.audience,n.type,n.date,n.status].filter(Boolean).join(' · ')),elem('p',n.message||''));if(n.status==='published'){const b=elem('button','Withdraw announcement');b.type='button';b.className='secondary';b.onclick=async()=>{if(!allow()||busy||!confirm('Withdraw this notice from all recipients?'))return;busy=true;counts();b.disabled=true;try{const batch=writeBatch(db);for(const id of n.recipients)batch.delete(doc(db,n.kind==='student'?'studentAnnouncements':'teacherAnnouncements',id,'notices',n._id));batch.update(doc(db,'academyNoticeHistory',n._id),{status:'withdrawn',withdrawnAt:serverTimestamp()});await batch.commit();$('notice-status').textContent='Announcement withdrawn.';await refresh()}catch(e){$('notice-status').textContent='Withdrawal failed: '+e.message;b.disabled=false}finally{busy=false;counts()}};row.append(b)}root.append(row)}if(!history.length)root.textContent='No announcements published yet.'}
 function renderEnrollmentCards(){
  const root=$('overview-class-counts'),courses=new Map();
  for(const student of students.flatMap(memberships)){
   const [course,year,savedBatch]=JSON.parse(key(student)),courseId=JSON.stringify([course,year]);
   const batch=usesCourseBatches(student.course)?savedBatch.trim():'';
   const name=course==='arabic-pronunciation'?'Arabic Pronunciation':courseNames.get(course)||course||'Unassigned';
   const hasSavedYear=year&&new RegExp('\\bYear\\s+'+year+'\\s*
   const entry=courses.get(courseId)||{title,students:new Map(),batches:new Map()};
   courses.set(courseId,entry);
   entry.students.set(student._id,student);
   if(!entry.batches.has(batch))entry.batches.set(batch,new Map());
   entry.batches.get(batch).set(student._id,student);
  }
  root.replaceChildren();
  for(const entry of [...courses.values()].sort((a,b)=>a.title.localeCompare(b.title))){
   const card=elem('details','');card.className='overview-tile';
   const summary=elem('summary','');
   const count=[...entry.batches.keys()].filter(Boolean).length;
   summary.append(elem('strong',entry.title),
    elem('b',entry.students.size+(entry.students.size===1?' Student':' Students')));
   if(count)summary.append(elem('small',count+(count===1?' Batch':' Batches')));
   card.append(summary);
   const studentsList=members=>{
    const list=elem('ul','');
    for(const student of [...members.values()].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''))))
     list.append(elem('li',[student.name||'Student',student.studentCode].filter(Boolean).join(' · ')));
    return list;
   };
   if(!count)card.append(studentsList(entry.students));
   else for(const [batch,members] of [...entry.batches].sort(([a],[b])=>!a?1:!b?-1:a.localeCompare(b,undefined,{numeric:true}))){
    const details=elem('details','');
    details.append(elem('summary',(batch||'Unassigned batch')+' · '+members.size+' student'+(members.size===1?'':'s')),studentsList(members));
    card.append(details);
   }
   root.append(card);
  }
 }
 async function refresh(){if(!allow())return;const token=++version;ready=false;counts();$('overview-status').textContent='Refreshing live records…';try{const [s,t,c,a,h]=await Promise.all(['students','teachers','courses','applications','academyNoticeHistory'].map(data));if(token!==version||!allow())return;students=s.filter(x=>x.recordStatus!=='archived');teachers=t.filter(x=>x.recordStatus!=='archived');history=h;const names=new Map(c.map(x=>[x._id,x.name||x._id]));courseNames=names;groups=new Map();for(const student of students.flatMap(memberships)){const k=key(student),[course,year,batch]=JSON.parse(k);const g=groups.get(k)||{label:[course==='arabic-pronunciation'?'Arabic Pronunciation':names.get(course)||course||'Unassigned',year?'Year '+year:'',batch].filter(Boolean).join(' · '),count:0,active:0};g.count++;if(eligible(student))g.active++;groups.set(k,g)}setCount('courses',new Set(c.filter(x=>x.published===true).map(x=>groupedCourse(x._id))).size);setCount('teachers',teachers.length);setCount('students',students.length);setCount('applications',a.filter(x=>!['Approved','Rejected'].includes(x.status)).length);setCount('announcements',history.filter(x=>x.status==='published').length);renderEnrollmentCards();ready=true;fill();renderHistory();$('overview-status').textContent='Counts updated from Academy records.'}catch(e){if(token!==version)return;ready=false;for(const id of ['courses','teachers','students','applications','announcements'])setCount(id,'—');$('overview-status').textContent='Unable to refresh counts: '+e.message;$('notice-status').textContent='Unable to load recipient directory: '+e.message;counts()}}
 $('overview-refresh').onclick=refresh;
 $('notice-form').onsubmit=async e=>{e.preventDefault();if(!allow()||busy||!ready)return;const selected=$('notice-audience').selectedOptions[0]?.textContent||'',recipients=chosen().map(x=>x._id),title=$('notice-title').value.trim(),message=$('notice-message').value.trim(),date=$('notice-date').value,type=$('notice-type').value;if(!title||!message||!recipients.length)return;if(recipients.length>499){$('notice-status').textContent='Select a smaller class or audience (maximum 499 recipients per notice).';return}if(!confirm('Publish to '+recipients.length+' recipient(s): '+selected+'?'))return;busy=true;counts();const audienceKind=kind;try{const ref=doc(collection(db,'academyNoticeHistory')),batch=writeBatch(db),notice={title,message,date,type,createdAt:serverTimestamp()};batch.set(ref,{...notice,kind:audienceKind,audience:selected,recipients,status:'published'});for(const id of recipients)batch.set(doc(db,audienceKind==='student'?'studentAnnouncements':'teacherAnnouncements',id,'notices',ref.id),notice);await batch.commit();$('notice-title').value='';$('notice-message').value='';$('notice-date').value='';$('notice-status').textContent='Published successfully to '+recipients.length+' recipient(s).';await refresh()}catch(err){$('notice-status').textContent='Publish failed: '+err.message}finally{busy=false;counts()}};
 return{refresh};
},'i').test(name);
   const title=year&&!hasSavedYear?name+' · Year '+year:name;
   const entry=courses.get(courseId)||{title,students:new Map(),batches:new Map()};
   courses.set(courseId,entry);
   entry.students.set(student._id,student);
   if(!entry.batches.has(batch))entry.batches.set(batch,new Map());
   entry.batches.get(batch).set(student._id,student);
  }
  root.replaceChildren();
  for(const entry of [...courses.values()].sort((a,b)=>a.title.localeCompare(b.title))){
   const card=elem('details','');card.className='overview-tile';
   const summary=elem('summary','');
   const count=[...entry.batches.keys()].filter(Boolean).length;
   summary.append(elem('strong',entry.title),
    elem('b',entry.students.size+(entry.students.size===1?' Student':' Students')));
   if(count)summary.append(elem('small',count+(count===1?' Batch':' Batches')));
   card.append(summary);
   const studentsList=members=>{
    const list=elem('ul','');
    for(const student of [...members.values()].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''))))
     list.append(elem('li',[student.name||'Student',student.studentCode].filter(Boolean).join(' · ')));
    return list;
   };
   if(!count)card.append(studentsList(entry.students));
   else for(const [batch,members] of [...entry.batches].sort(([a],[b])=>!a?1:!b?-1:a.localeCompare(b,undefined,{numeric:true}))){
    const details=elem('details','');
    details.append(elem('summary',(batch||'Unassigned batch')+' · '+members.size+' student'+(members.size===1?'':'s')),studentsList(members));
    card.append(details);
   }
   root.append(card);
  }
 }
 async function refresh(){if(!allow())return;const token=++version;ready=false;counts();$('overview-status').textContent='Refreshing live records…';try{const [s,t,c,a,h]=await Promise.all(['students','teachers','courses','applications','academyNoticeHistory'].map(data));if(token!==version||!allow())return;students=s.filter(x=>x.recordStatus!=='archived');teachers=t.filter(x=>x.recordStatus!=='archived');history=h;const names=new Map(c.map(x=>[x._id,x.name||x._id]));courseNames=names;groups=new Map();for(const student of students.flatMap(memberships)){const k=key(student),[course,year,batch]=JSON.parse(k);const g=groups.get(k)||{label:[course==='arabic-pronunciation'?'Arabic Pronunciation':names.get(course)||course||'Unassigned',year?'Year '+year:'',batch].filter(Boolean).join(' · '),count:0,active:0};g.count++;if(eligible(student))g.active++;groups.set(k,g)}setCount('courses',new Set(c.filter(x=>x.published===true).map(x=>groupedCourse(x._id))).size);setCount('teachers',teachers.length);setCount('students',students.length);setCount('applications',a.filter(x=>!['Approved','Rejected'].includes(x.status)).length);setCount('announcements',history.filter(x=>x.status==='published').length);renderEnrollmentCards();ready=true;fill();renderHistory();$('overview-status').textContent='Counts updated from Academy records.'}catch(e){if(token!==version)return;ready=false;for(const id of ['courses','teachers','students','applications','announcements'])setCount(id,'—');$('overview-status').textContent='Unable to refresh counts: '+e.message;$('notice-status').textContent='Unable to load recipient directory: '+e.message;counts()}}
 $('overview-refresh').onclick=refresh;
 $('notice-form').onsubmit=async e=>{e.preventDefault();if(!allow()||busy||!ready)return;const selected=$('notice-audience').selectedOptions[0]?.textContent||'',recipients=chosen().map(x=>x._id),title=$('notice-title').value.trim(),message=$('notice-message').value.trim(),date=$('notice-date').value,type=$('notice-type').value;if(!title||!message||!recipients.length)return;if(recipients.length>499){$('notice-status').textContent='Select a smaller class or audience (maximum 499 recipients per notice).';return}if(!confirm('Publish to '+recipients.length+' recipient(s): '+selected+'?'))return;busy=true;counts();const audienceKind=kind;try{const ref=doc(collection(db,'academyNoticeHistory')),batch=writeBatch(db),notice={title,message,date,type,createdAt:serverTimestamp()};batch.set(ref,{...notice,kind:audienceKind,audience:selected,recipients,status:'published'});for(const id of recipients)batch.set(doc(db,audienceKind==='student'?'studentAnnouncements':'teacherAnnouncements',id,'notices',ref.id),notice);await batch.commit();$('notice-title').value='';$('notice-message').value='';$('notice-date').value='';$('notice-status').textContent='Published successfully to '+recipients.length+' recipient(s).';await refresh()}catch(err){$('notice-status').textContent='Publish failed: '+err.message}finally{busy=false;counts()}};
 return{refresh};
}