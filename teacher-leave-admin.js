import {collection,doc,getDocs,getDocsFromServer,getDoc,query,where,documentId,runTransaction,FieldPath,serverTimestamp,arrayUnion,Timestamp} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import {isSameClass,findMakeupRecord,isLockedRequest} from './class-reschedule-utils.js';
export function initTeacherLeaveAdmin({db,auth,allow}){
 const $=id=>document.getElementById(id),root=$('teacherLeaveCards'),status=$('teacherLeaveStatus'),month=$('teacherLeaveMonth'),refresh=$('teacherLeaveRefresh');
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).formatToParts(new Date());
 month.value=now.find(p=>p.type==='year').value+'-'+now.find(p=>p.type==='month').value;
 const node=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n};
 const dateLabel=d=>d.split('-').reverse().join('/');
 let version=0;
 const reviewed=rec=>['approved','rejected'].includes(rec?.leaveStatus);
 const matches=(req,row)=>req.originalDate===row.day&&(row.key===null||isSameClass(req,row.rec));
 async function mutate(row,decision){
  if(!allow()||!auth.currentUser)throw Error('Admin access required');
  const user=auth.currentUser,ref=doc(db,'teacherAttendance',row.teacherId,'days',row.day);
  const reversing=['reset','cancel_makeup'].includes(decision);
  let related=[];
  if(reversing){
   // Fail closed when a postponement may already be pending, approved or completed.
   const snap=await getDocsFromServer(collection(db,'classRescheduleRequests',row.teacherId,'requests'));
   related=snap.docs.filter(d=>matches(d.data(),row));
   if(related.some(d=>isLockedRequest(d.data())))throw Error('An active or approved class reschedule exists. Review it in Class Postponement first.');
  }
  await runTransaction(db,async tx=>{
   if(!allow()||auth.currentUser?.uid!==user.uid)throw Error('Admin access required');
   const snap=await tx.get(ref),data=snap.data(),rec=row.key===null?data:data?.subjects?.[row.key];
   if(rec?.status!=='leave')throw Error('Leave record has changed. Refresh.');
   if(reversing){
    if(rec.leaveStatus!==row.rec.leaveStatus||Boolean(rec.makeupRequested)!==Boolean(row.rec.makeupRequested))throw Error('Leave record has changed. Refresh.');
    for(const req of related){
     const fresh=await tx.get(doc(db,'classRescheduleRequests',row.teacherId,'requests',req.id));
     if(isLockedRequest(fresh.data()))throw Error('An active class reschedule exists. Review it first.');
    }
   }
   let fields;
   if(decision==='reset'||decision==='cancel_makeup'){
    if(decision==='reset'&&!reviewed(rec))throw Error('Leave is already pending.');
    if(decision==='cancel_makeup'&&!rec.makeupRequested)throw Error('No makeup request to cancel.');
    const history={action:decision,actorUid:user.uid,at:Timestamp.now(),previousLeaveStatus:rec.leaveStatus||'pending',previousMakeupRequested:!!rec.makeupRequested,previousReviewedAt:rec.leaveReviewedAt||null,previousReviewedBy:rec.leaveReviewedBy||'',previousMakeupRequestedAt:rec.makeupRequestedAt||null};
    fields={makeupRequested:false,makeupRequestedAt:null,leaveResetHistory:arrayUnion(history),leaveLastResetAt:serverTimestamp(),leaveLastResetBy:user.uid};
    if(decision==='reset')Object.assign(fields,{leaveStatus:'pending',leaveReviewedAt:null,leaveReviewedBy:''});
   }else if(decision==='makeup'){
    if(rec.leaveStatus!=='approved'||row.key===null)throw Error('Approve subject-wise leave first.');
    if(rec.makeupRequested)throw Error('Makeup already requested.');
    fields={makeupRequested:true,makeupRequestedAt:serverTimestamp()};
   }else{
    if(!['approved','rejected'].includes(decision))throw Error('Invalid decision.');
    if(reviewed(rec))throw Error('Leave already reviewed. Refresh.');
    fields={leaveStatus:decision,leaveReviewedAt:serverTimestamp(),leaveReviewedBy:user.email||''};
   }
   if(row.key===null)tx.update(ref,fields);
   else tx.update(ref,...Object.entries(fields).flatMap(([k,v])=>[new FieldPath('subjects',row.key,k),v]));
  });
 }
 async function load(){
  const token=++version;if(!allow()||!auth.currentUser)return;
  const uid=auth.currentUser.uid,valid=()=>token===version&&allow()&&auth.currentUser?.uid===uid;
  root.replaceChildren();refresh.disabled=true;status.textContent='Loading teacher leave requests…';
  try{
   const value=month.value;if(!/^\d{4}-\d{2}$/.test(value))throw Error('Choose a month.');
   const teachers=await getDocs(collection(db,'teachers'));
   const results=await Promise.allSettled(teachers.docs.map(async t=>{
    const days=await getDocs(query(collection(db,'teacherAttendance',t.id,'days'),where(documentId(),'>=',value+'-01'),where(documentId(),'<=',value+'-31')));
    const rows=[];for(const d of days.docs){const data=d.data();const entries=Object.entries(data.subjects||{});for(const [key,rec] of entries)if(rec?.status==='leave')rows.push({teacherId:t.id,name:t.data().name||'Teacher',day:d.id,key,rec});if(!entries.length&&data.status==='leave')rows.push({teacherId:t.id,name:t.data().name||'Teacher',day:d.id,key:null,rec:data});}
    if(!rows.length)return rows;
    let requests;try{const res=await getDocs(collection(db,'classRescheduleRequests',t.id,'requests'));requests=res.docs.map(d=>({...d.data(),id:d.id}));}catch{requests=null}
    for(const row of rows){
     row.requestKnown=requests!==null;const matching=requests?.filter(r=>matches(r,row))||[];row.activeReschedule=matching.some(isLockedRequest);row.request=matching.sort((a,b)=>Number(isLockedRequest(b))-Number(isLockedRequest(a))||(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0))[0];
     if(row.request?.status==='approved'&&row.request.confirmedDate){
      try{const d=await getDoc(doc(db,'teacherAttendance',t.id,'days',row.request.confirmedDate));row.completed=!!findMakeupRecord(d.data()?.subjects,row.request,row.request.id)}catch{row.completed=null}
     }
    }return rows;
   }));
   if(!valid())return;
   const rows=results.flatMap(r=>r.status==='fulfilled'?r.value:[]).sort((a,b)=>Number(['approved','rejected'].includes(a.rec.leaveStatus))-Number(['approved','rejected'].includes(b.rec.leaveStatus))||b.day.localeCompare(a.day));
   const failed=results.filter(r=>r.status==='rejected').length,pending=rows.filter(r=>!['approved','rejected'].includes(r.rec.leaveStatus)).length;
   $('teacherLeaveCount').textContent=pending+' Pending';
   status.textContent=rows.length+' leave request(s) · '+pending+' pending'+(failed?' · '+failed+' teacher record(s) could not be read; results incomplete.':'');
   if(!rows.length)root.append(node('p',failed?'No readable requests. Refresh to retry.':'No leave requests for this month.'));
   for(const row of rows){
    const r=row.rec,card=node('div');card.className='record';card.style.cssText='margin:10px 0;border-left:4px solid '+(r.leaveStatus==='approved'?'#287a50':r.leaveStatus==='rejected'?'#a23b3b':'#bd862c');
    card.append(node('h4',row.name+' · '+dateLabel(row.day)),node('p',[r.course,r.batch,r.subject,r.timing].filter(Boolean).join(' · ')||'Teacher daily leave'),node('p','Reason: '+(r.reason||'Not provided')),node('p','Leave: '+(r.leaveStatus==='approved'?'✅ Approved':r.leaveStatus==='rejected'?'❌ Rejected':'🟡 Pending Admin Approval')));
    const req=row.request;
    card.append(node('p','Makeup: '+(!row.requestKnown?'Unable to verify':row.completed?'✅ Completed':req?.status==='approved'?'Confirmed '+dateLabel(req.confirmedDate)+' · '+req.confirmedTime+(row.completed===null?' (completion not verified)':''):req?.status==='pending'?'Pending Admin Approval':req?.status==='date_change_requested'?'Different date requested':r.makeupRequested?'Requested — waiting for teacher':'⚠ Class not rescheduled')));
    const actions=node('div');actions.className='actions';
    function action(label,decision){const b=node('button',label);b.type='button';b.onclick=async()=>{if(!confirm(label+' for '+row.name+'?'+(decision==='reset'?' The leave returns to pending and any unsubmitted makeup request is cancelled. Attendance and history are preserved.':decision==='cancel_makeup'?' The leave decision will remain unchanged.':'')))return;b.disabled=true;try{await mutate(row,decision);await load()}catch(e){status.textContent='Update failed: '+e.message;b.disabled=false}};actions.append(b)}
    if(!['approved','rejected'].includes(r.leaveStatus)){action('✓ Approve Leave','approved');action('✕ Reject Leave','rejected')}
    if(r.leaveStatus==='approved'&&row.key!==null&&!r.makeupRequested&&row.requestKnown&&(!req||req.status==='rejected'))action('Request Makeup Class','makeup');
    if(row.requestKnown&&!row.activeReschedule){
     if(reviewed(r))action('↻ Reset to Pending','reset');
     if(r.makeupRequested)action('Cancel Makeup Request','cancel_makeup');
    }else if(reviewed(r)||r.makeupRequested){
     card.append(node('p',row.requestKnown?'Reset unavailable while a class reschedule is active or approved. Review Class Postponement first.':'Reset unavailable until class reschedule status can be verified.'));
    }
    if(r.makeupRequested&&(!req||req.status==='rejected')){const msg=node('textarea');msg.readOnly=true;msg.rows=3;msg.value='Assalamu Alaikum '+row.name+', please submit a makeup class request for '+dateLabel(row.day)+' — '+(r.subject||'')+' ('+(r.course||'')+').';msg.setAttribute('aria-label','Makeup request message to copy and share');card.append(msg);}
    card.append(actions);root.append(card);
   }
  }catch(e){if(valid())status.textContent='Could not load leaves: '+e.message}
  finally{if(valid())refresh.disabled=false}
 }
 refresh.onclick=load;month.onchange=load;return {load};
}
