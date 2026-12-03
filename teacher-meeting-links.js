import{collection,doc,query,where,onSnapshot,writeBatch,serverTimestamp}from'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import{safeLiveMeetingLink}from'./academy-live-classes.js?v=100';
const node=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const button=(text,fn)=>{const b=node('button',text);b.type='button';b.onclick=fn;return b};
const records=s=>s.docs.map(d=>({...d.data(),id:d.id}));
const string=v=>String(v??'');
const same=(a,b)=>a.course===b.courseId&&string(a.batch)===b.batch&&a.subject===b.subject;
export function meetingTargets(assignment){
 const seen=new Set(),out=[];
 for(const [studentIndex,s]of (Array.isArray(assignment?.students)?assignment.students:[]).entries()){
  const id=string(s?.id);if(!id||id.includes('/')||seen.has(id))continue;
  seen.add(id);out.push({id,studentIndex});
 }return out
}
export function meetingAssignmentOptions(assignments){
 return (Array.isArray(assignments)?assignments:[]).map((a,index)=>({a,index})).filter(({a})=>a&&typeof a.course==='string'&&a.course&&typeof a.subject==='string'&&a.subject&&typeof a.batch==='string'&&(!(a.course==='maktab'||a.course==='childrens-quran-maktab')||a.batch||a.batchesEnabled===false));
}
function field(root,label,tag,attrs={}){const l=node('label',label),x=node(tag);for(const [k,v]of Object.entries(attrs))x[k]=v;l.append(x);root.append(l);return x}
function card(v,courseName){
 const box=node('article',undefined,'teacher-meeting-card');
 box.append(node('strong',v.subject||'Live class'),node('p',courseName||v.courseId),node('p','Class timing (IST): '+v.timing));
 if(v.batch)box.append(node('small','Batch: '+v.batch));
 const u=safeLiveMeetingLink(v.url);if(u){const link=node('a','Join Class →','lc-open');link.href=u;link.target='_blank';link.rel='noopener noreferrer';box.append(link)}return box;
}
export function mountTeacherMeetingLinks({db,id,container,isCurrent}){
 const box=node('section',undefined,'learning-centre teacher-meeting-links');container.prepend(box);
 box.append(node('h3','My Class Meeting Links'),node('p','Choose your assigned class and subject. Save the regular class time and meeting link once. Students in your current roster will see the latest link automatically.'));
 const form=node('form'),pick=field(form,'Select class / subject','select',{required:true}),timing=field(form,'Class timing (IST)','input',{required:true,maxLength:150,placeholder:'e.g. Monday to Friday, 2:30–3:30 PM'}),url=field(form,'Google Meet / Zoom link','input',{type:'url',required:true,maxLength:1000,placeholder:'https://meet.google.com/...'}),count=node('p'),save=node('button','Save & show to students');save.type='submit';save.disabled=true;form.append(count,save);box.append(form);
 const status=node('p','Loading assigned classes…');status.setAttribute('role','status');const list=node('div');box.append(status,node('h4','Saved meeting links'),list);
 let assignments=[],saved=[],rosterReady=false,savedReady=false,busy=false,closed=false;
 const alive=()=>!closed&&isCurrent()&&box.isConnected;
 const selected=()=>meetingAssignmentOptions(assignments).find(x=>String(x.index)===pick.value);
 const existing=a=>saved.find(v=>same(a,v));
 function updateCount(){const current=selected(),n=current?meetingTargets(current.a).length:0;count.textContent=current?n+' assigned student(s). Approved student logins can see the saved link.':'Choose an assigned class and subject.';save.disabled=busy||!rosterReady||!savedReady||!current||!n}
 function fill(){const current=selected();const prior=current?existing(current.a):null;timing.value=prior?.timing||current?.a.timing||'';url.value=prior?.url||'';updateCount()}
 pick.onchange=fill;
 function showSaved(){list.replaceChildren();for(const v of saved){const assignment=meetingAssignmentOptions(assignments).find(x=>same(x.a,v));const c=card(v,assignment?.a.courseName);c.append(node('small',(v.recipientIds||[]).length+' students at last save'+(assignment?'':' · Assignment no longer available')));c.append(button('Remove link',async()=>{if(!alive()||busy||!confirm('Remove this meeting link from the student dashboards?'))return;busy=true;updateCount();try{const batch=writeBatch(db);for(const sid of v.recipientIds||[])batch.delete(doc(db,'teacherMeetingInbox',sid,'items',id+'__'+v.id));batch.delete(doc(db,'teacherMeetingLinks',id,'items',v.id));await batch.commit();status.textContent='Meeting link removed.'}catch(err){status.textContent='Remove failed: '+err.message}finally{busy=false;updateCount()}}));list.append(c)}if(!saved.length)list.textContent='No meeting links saved yet.'}
 function setAssignments(next){if(!alive())return;const old=selected()?.a;assignments=Array.isArray(next)?next:[];rosterReady=true;pick.replaceChildren(new Option('Choose assigned class / subject',''));for(const {a,index}of meetingAssignmentOptions(assignments)){pick.add(new Option([a.courseName||a.course,a.batch,a.subject].filter(Boolean).join(' · '),String(index)))}if(old){const match=meetingAssignmentOptions(assignments).find(({a})=>a.course===old.course&&a.batch===old.batch&&a.subject===old.subject);if(match)pick.value=String(match.index)}fill();showSaved();if(savedReady)status.textContent=meetingAssignmentOptions(assignments).length?'Choose a class to save its link.':'No eligible class assignments. Contact Admin.'}
 form.onsubmit=async ev=>{ev.preventDefault();if(!alive()||busy||!rosterReady||!savedReady)return;const current=selected();if(!current)return;const {a,index}=current,clean=safeLiveMeetingLink(url.value),time=timing.value.trim(),targets=meetingTargets(a);if(!clean||!time||time.length>150||!targets.length){status.textContent='Enter a valid HTTPS link, class timing and choose a class with students.';return}
  const previous=existing(a),recipientIds=targets.map(x=>x.id),removed=(previous?.recipientIds||[]).filter(sid=>!recipientIds.includes(sid));
  if(targets.length+removed.length>499){status.textContent='Class exceeds the safe atomic save limit (499 student deliveries/removals). Nothing was saved.';return}
  if(!confirm('Save '+a.subject+' meeting link for '+targets.length+' assigned students?'))return;
  busy=true;updateCount();try{
   const ref=previous?doc(db,'teacherMeetingLinks',id,'items',previous.id):doc(collection(db,'teacherMeetingLinks',id,'items')),batch=writeBatch(db);
   const data={teacherId:id,meetingId:ref.id,courseId:a.course,batch:a.batch,subject:a.subject,timing:time,url:clean,assignmentIndex:index,updatedAt:serverTimestamp()};
   batch.set(ref,{...data,recipientIds});
   for(const {id:sid,studentIndex}of targets)batch.set(doc(db,'teacherMeetingInbox',sid,'items',id+'__'+ref.id),{...data,studentIndex});
   for(const sid of removed)batch.delete(doc(db,'teacherMeetingInbox',sid,'items',id+'__'+ref.id));
   await batch.commit();status.textContent='Saved successfully for '+recipientIds.length+' assigned students.';
  }catch(err){status.textContent='Save failed: '+err.message+' Refresh your class assignments and try again.'}finally{busy=false;updateCount()}
 };
 const off=onSnapshot(collection(db,'teacherMeetingLinks',id,'items'),snap=>{if(!alive())return;saved=records(snap);const first=!savedReady;savedReady=true;if(first)fill();else updateCount();showSaved();if(first)status.textContent=rosterReady?'Choose a class to save its link.':'Loading assigned classes…'},()=>{if(alive()){savedReady=false;updateCount();status.textContent='Meeting links unavailable. Refresh your login.'}});
 return{setAssignments,stop(){closed=true;off();box.remove()}}
}

export function subjectMeetingFor(assignment,assignments,meetings){
 const subject=string(assignment.subject).trim(),candidates=meetings.filter(v=>string(v.subject).trim()===subject);
 if(assignment.teacherId){const exact=candidates.filter(v=>v.teacherId===assignment.teacherId);return exact.length===1?exact[0]:null}
 const peers=assignments.filter(a=>string(a.subject).trim()===subject);
 return peers.length===1&&candidates.length===1?candidates[0]:null
}
export function createSubjectJoinSlot(row,assignment,timingNode){
 const host=node('div',undefined,'subject-join-slot');row.append(host);
 const slot={assignment,host,timingNode};updateSubjectJoinSlot(slot,null,'loading');return slot
}
function updateSubjectJoinSlot(slot,meeting,state){
 const {assignment,host,timingNode}=slot;host.replaceChildren();
 timingNode.textContent='🕒 Class timing: '+(meeting?.timing||assignment.timing||'Not scheduled');
 const url=meeting&&safeLiveMeetingLink(meeting.url);
 if(url){const action=node('a','▶ Join Class','subject-join-action');action.href=url;action.target='_blank';action.rel='noopener noreferrer';host.append(action)}
 else{const action=node('button','▶ Join Class','subject-join-action');action.type='button';action.disabled=true;host.append(action,node('small',state==='loading'?'Checking class link…':state==='error'?'Link unavailable. Please refresh.':'Waiting for teacher to save meeting link.'))}
}
export function mountStudentMeetingLinks({db,id,access,courseName,container,isCurrent,slots}){
 const inline=Array.isArray(slots),box=inline?container:node('section',undefined,'learning-centre teacher-meeting-links'),list=inline?null:node('div');if(!inline){box.append(node('h3','My Class Timings & Meeting Links'),list);container.prepend(box)}
 const show=(meetings,state)=>{if(inline){const assignments=slots.map(s=>s.assignment);for(const slot of slots)updateSubjectJoinSlot(slot,subjectMeetingFor(slot.assignment,assignments,meetings),state);return}list.replaceChildren();for(const v of meetings)list.append(card(v,courseName));if(!meetings.length)list.textContent=state==='loading'?'Loading teacher meeting links…':state==='error'?'Meeting links unavailable. Refresh or contact Admin.':'Your teacher has not saved a class meeting link yet.'};
 const course=string(access.course),batch=string(access.batch);
 if(!course){show([],'empty');return()=>{}}
 show([],'loading');
 let stopped=false,observer,off=()=>{};
 const stop=()=>{if(stopped)return;stopped=true;observer?.disconnect();off()};
 const alive=()=>!stopped&&isCurrent()&&box.isConnected;
 // Both constraints are needed by the server rules. A moved student cannot
 // query a former course or a different batch, even using a modified client.
 const q=query(collection(db,'teacherMeetingInbox',id,'items'),where('courseId','==',course),where('batch','in',batch?['',batch]:['']));
 off=onSnapshot(q,snap=>{if(!alive()){stop();return}const all=records(snap).sort((a,b)=>string(a.subject).localeCompare(string(b.subject)));show(all,'ready')},()=>{if(alive())show([],'error');else stop()});
 if('MutationObserver'in window){observer=new MutationObserver(()=>{if(!alive())stop()});observer.observe(document.body,{childList:true,subtree:true})}return stop
}
