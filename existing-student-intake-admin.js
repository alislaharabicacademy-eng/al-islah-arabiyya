/* Existing Academy student self-registration - ADMIN ONLY.
 * Create/close a time-limited shared link; queue applicant-proposed data.
 * Requests NEVER become official students until an administrator verifies
 * the prior register and saves the historical enrollment in Student Details.
 */
import {collection,doc,getDoc,getDocs,query,limit,setDoc,updateDoc,serverTimestamp,Timestamp,writeBatch,runTransaction} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import {isProfilePhoto} from './profile-photo.js';
import {academyCourseLabel,pronunciationGroupKey,verifiedArabicEnrollment} from './academy-course-catalog-core.js';
import {matchingStudentForRequest,requestReviewBucket} from './existing-student-review-utils.js';
import {isVerifiedAcademyAdmin} from './academy-admin-access.js';

export function initExistingStudentIntakeAdmin({db,auth,onReview,onRecoverApproved,onEnrollmentSync}){
 const $=id=>document.getElementById(id);
 const info=$('existingIntakeAdminStatus');
 const create=$('existingIntakeCreateLink'),copy=$('existingIntakeCopyLink');
 const close=$('existingIntakeCloseLink'),refresh=$('existingIntakeRefresh');
 let activeToken=null;
 const currentAdmin=()=>isVerifiedAcademyAdmin(db,auth.currentUser);
 const tokenOk=v=>/^[a-f0-9]{64}$/.test(String(v||''));
 const linkUrl=v=>{
  const u=new URL('existing-student-registration.html',location.href);
  u.searchParams.set('key',v);
  return u.href;
 };
 const randomToken=()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map(v=>v.toString(16).padStart(2,'0')).join('');
 };
 const label=(name,value)=>{
  const p=document.createElement('p'),b=document.createElement('strong');
  b.textContent=name+': ';
  p.append(b,document.createTextNode(String(value??'—')));
  return p;
 };
 function button(title,handler,secondary=true){
  const b=document.createElement('button');b.type='button';b.textContent=title;
  if(secondary)b.className='secondary';
  b.onclick=handler;
  return b;
 }
 async function getAllLinks(){
  const snapshot=await getDocs(collection(db,'existingStudentIntakeLinks'));
  return snapshot.docs;
 }
 async function refreshLinks(){
  if(!(await currentAdmin()))return;
  info.textContent='Checking existing-student registration links…';
  try{
   const links=await getAllLinks(),now=Date.now();
   const valid=links.filter(x=>x.data().enabled===true &&
    x.data().expiresAt?.toMillis?.()>now).sort((a,b)=>
    (b.data().createdAt?.toMillis?.()||0)-(a.data().createdAt?.toMillis?.()||0));
   activeToken=valid[0]?.id||null;
   copy.disabled=close.disabled=!activeToken;
   info.textContent=activeToken?
    '✅ Existing Student Self-Registration is OPEN. Share the private link only with current Academy students/parents. New requests require Admin review.':
    '🔒 Registration CLOSED. Create a private share link before asking existing students to fill the form.';
  }catch(error){
   activeToken=null;copy.disabled=close.disabled=true;
   info.textContent='Could not check registration links: '+(error.message||error);
  }
 }
 async function copyActive(){
  if(!tokenOk(activeToken))return;
  const url=linkUrl(activeToken);
  try{
   await navigator.clipboard.writeText(url);
   info.textContent='✅ Existing Student Registration link copied. Share in the existing Academy student/parent WhatsApp group. Do not post it as a new admission link.';
  }catch(error){
   prompt('Copy Existing Academy Student Registration Link:',url);
  }
 }
 create.onclick=async()=>{
  if(!(await currentAdmin()))return;
  if(activeToken&&!confirm('Rotate the current existing-student link? The previous link will be closed for new submissions.'))return;
  create.disabled=true;info.textContent='Creating a new secure 30-day link…';
  try{
   const links=await getAllLinks();
   const token=randomToken();
   const batch=writeBatch(db);
   // Old links are closed rather than deleted; previous submissions remain.
   for(const item of links.filter(x=>x.data().enabled===true).slice(0,350))
    batch.update(item.ref,{enabled:false,closedAt:serverTimestamp()});
   batch.set(doc(db,'existingStudentIntakeLinks',token),{
    enabled:true,createdAt:serverTimestamp(),
    expiresAt:Timestamp.fromDate(new Date(Date.now()+30*86400000)),
    createdBy:auth.currentUser.uid
   });
   await batch.commit();
   activeToken=token;
   copy.disabled=close.disabled=false;
   info.textContent='✅ Secure 30-day registration link created. Copy it and share it only with already-studying students/parents.';
   await copyActive();
  }catch(e){info.textContent='Unable to create link: '+(e.message||e)}
  finally{create.disabled=false}
 };
 copy.onclick=copyActive;
 close.onclick=async()=>{
  if(!(await currentAdmin())||!activeToken)return;
  if(!confirm('Close the Existing Academy Student Registration link now? Submitted requests will remain in the Admin review queue.'))return;
  close.disabled=true;
  try{
   const links=await getAllLinks();
   const batch=writeBatch(db);
   for(const item of links.filter(x=>x.data().enabled===true).slice(0,350))
    batch.update(item.ref,{enabled:false,closedAt:serverTimestamp()});
   await batch.commit();
   activeToken=null;copy.disabled=true;
   info.textContent='🔒 Existing Student Registration is now CLOSED. Submitted requests are still available below.';
  }catch(e){info.textContent='Unable to close link: '+(e.message||e)}
  finally{close.disabled=false}
 };

 const pageConfig={
  studentPending:{prefix:'existingIntakePending',label:'Pending',bucket:'pending'},
  studentApproved:{prefix:'existingIntakeApproved',label:'Approved',bucket:'approved'},
  studentClosed:{prefix:'existingIntakeClosed',label:'Closed',bucket:'archived'}
 };
 const pageState=Object.fromEntries(Object.entries(pageConfig).map(([id,config])=>[
  id,{...config,selectedCourse:null}
 ]));
 let cachedRequests=[],cachedCourseNames=new Map(),cachedCourseIds=[],cachedOfficial=[];
 const pageDom=(page,suffix)=>$(page.prefix+suffix);
 const groupCourse=course=>pronunciationGroupKey(course,cachedCourseNames);
 function fullCourseLabel(course){
  if(groupCourse(course)==='arabic-pronunciation')return 'Arabic Pronunciation';
  return String(cachedCourseNames.get(course)||academyCourseLabel(
   String(course||'Unassigned').replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase())
  )||'Unassigned');
 }
 const maktabLabelMatch=(form,student,id)=>form.course==='childrens-quran-maktab'&&student.course==='maktab'&&form.studentId===id&&/^ALIA[0-9]{5}$/.test(String(form.studentCode||''))&&form.studentCode===student.studentCode&&samePerson(form,student)&&Boolean(String(form.batch||'').trim())&&String(form.batch).trim().toLowerCase()===String(student.batch||'').trim().toLowerCase()&&String(student.state||'').toLowerCase()==='active'&&student.recordStatus!=='archived'&&!(student.additionalEnrollments||[]).some(e=>e.course==='childrens-quran-maktab');
 function approvedLink(item){
  const {row,data}=item;
  const linked=cachedOfficial.filter(x=>(data.studentId&&x.id===data.studentId)||x.data.existingStudentRequestId===row.id);
  if(linked.length!==1){
   const byCode=data.studentCode?cachedOfficial.filter(x=>x.data.studentCode===data.studentCode):[];
   if(linked.length===0&&byCode.length===1)return {status:'Review student ID link',student:byCode[0]};
   return {status:linked.length>1||byCode.length>1?'Conflicting student links':'No verified official student record'};
  }
  const student=linked[0],record=student.data;
  if(data.studentCode&&record.studentCode&&data.studentCode!==record.studentCode)return {status:'Student ID mismatch — review',student};
  if(maktabLabelMatch(data,record,student.id)){
   const v=data.maktabLabelVerification;
   if(v?.studentId===student.id&&v?.studentCode===record.studentCode&&v?.batch===record.batch&&v?.officialCourse==='maktab')return {status:'Linked — active in verified legacy Maktab class',student,active:true};
   return {status:'Same student and batch — Maktab course label needs confirmation',student,maktabCandidate:true};
  }
  if(groupCourse(record.course)!==groupCourse(data.course)){
   if(groupCourse(data.course)==='arabic-pronunciation'&&verifiedArabicEnrollment(record,cachedCourseNames))return {status:'Linked — verified additional enrollment',student,active:true};
   const extra=(Array.isArray(record.additionalEnrollments)?record.additionalEnrollments:[]).find(e=>groupCourse(e.course)===groupCourse(data.course));
   return {status:extra?'Additional course: '+String(extra.state||'Not verified'):'Official student is in another course',student};
  }
  const inactive=['inactive','archived','completed','withdrawn','rejected','deleted','suspended'].includes(String(record.state||'').toLowerCase())||record.recordStatus==='archived';
  return {status:inactive?'Linked — not active':'Linked — active in this course',student,active:!inactive};
 }
 const samePerson=(a,b)=>Boolean(a?.name&&a?.dob)&&String(a.name).trim().replace(/\s+/g,' ').toLowerCase()===String(b?.name||'').trim().replace(/\s+/g,' ').toLowerCase()&&String(a.dob)===String(b?.dob||'');
 async function deleteOrphanTestForm(item){
  if(!(await currentAdmin()))throw Error('Verified Admin sign-in required.');
  const ref=item.row.ref;
  const [fresh,students]=await Promise.all([getDoc(ref),getDocs(collection(db,'students'))]);
  if(!fresh.exists()||fresh.data().status!=='Approved')throw Error('Approved form no longer available.');
  const form=fresh.data(),code=String(form.studentCode||'');
  if(!/^ALIA[0-9]{5}$/.test(code))throw Error('Original student ID is missing. Manual review required.');
  const matches=students.docs.filter(d=>(form.studentId&&d.id===form.studentId)||d.data().studentCode===code||samePerson(form,d.data())||d.data().existingStudentRequestId===item.row.id);
  if(matches.length)throw Error('An official student exists. No records deleted.');
  if(!confirm('Permanently delete this orphan TEST registration '+code+'? Confirm it is test data, not a real student. The original ALIA ID will remain reserved.'))return false;
  if(prompt('Type the exact Student ID '+code+' to confirm deletion:')!==code)return false;
  await runTransaction(db,async tx=>{
   const latest=await tx.get(ref);
   if(!latest.exists()||latest.data().status!=='Approved'||latest.data().studentCode!==code||latest.data().studentId!==form.studentId||!samePerson(latest.data(),form))throw Error('Form changed. No records deleted.');
   if(form.studentId){
    const [record,access]=await Promise.all([tx.get(doc(db,'students',form.studentId)),tx.get(doc(db,'studentAccess',form.studentId))]);
    if(record.exists()||access.exists())throw Error('Official student or login record still exists. Review before deletion.');
   }
   tx.delete(ref);
  });
  if((await getDoc(ref)).exists())throw Error('Deletion could not be verified.');
  info.textContent='Test registration '+code+' permanently deleted. No other student records changed.';
  await refreshRequests();
  return true;
 }
 async function verifyMaktabLabels(page,button,status){
  if(!(await currentAdmin()))return;
  button.disabled=true;
  try{
   const [forms,students]=await Promise.all([getDocs(collection(db,'existingStudentRequests')),getDocs(collection(db,'students'))]);
   const candidates=[],blocked=[];
   for(const form of forms.docs.filter(d=>d.data().status==='Approved'&&d.data().course==='childrens-quran-maktab')){
    const f=form.data(),matches=students.docs.filter(d=>d.id===f.studentId||(f.studentCode&&d.data().studentCode===f.studentCode)||samePerson(f,d.data())||d.data().existingStudentRequestId===form.id);
    if(matches.length!==1){blocked.push(f.studentCode||form.id);continue}
    const target=matches[0],st=target.data();
    if(st.course==='childrens-quran-maktab')continue;
    if(!maktabLabelMatch(f,st,target.id)){blocked.push(f.studentCode||form.id);continue}
    const old=f.maktabLabelVerification;
    if(old?.studentId===target.id&&old?.studentCode===st.studentCode&&old?.batch===st.batch&&old?.officialCourse==='maktab')continue;
    candidates.push({form,target,code:f.studentCode});
   }
   const plan=candidates.length+' exact identity and batch matches; '+blocked.length+' forms require separate review.';
   status.textContent=plan;
   if(!candidates.length)return;
   if(!confirm(plan+' Confirm that these historical Children’s Quran Maktab forms refer to the SAME existing Maktab enrollment, not a second course. '+candidates.map(c=>c.code).join(', ')+'. Only registration verification metadata will change. Continue?'))return;
   let count=0;const failed=[];
   for(const c of candidates){
    try{
     await runTransaction(db,async tx=>{
      const [f,st]=await Promise.all([tx.get(c.form.ref),tx.get(c.target.ref)]);
      if(!f.exists()||!st.exists()||f.data().status!=='Approved'||!maktabLabelMatch(f.data(),st.data(),c.target.id))throw Error('Identity or batch changed');
      tx.update(c.form.ref,{maktabLabelVerification:{studentId:c.target.id,studentCode:c.code,batch:st.data().batch,officialCourse:'maktab',verifiedAt:serverTimestamp(),verifiedBy:auth.currentUser.uid}});
     });count++;
    }catch(e){failed.push(c.code+': '+e.message)}
   }
   await refreshRequests();
   const message=count+' legacy Maktab links verified. '+blocked.length+' need review. '+failed.join(' | ')+' No student course, ID, fees or attendance changed.';
   pageDom(page,'Students').prepend(label('Verification result',message));
  }catch(e){status.textContent='Verification failed: '+e.message}
  finally{button.disabled=false}
 }
 async function repairApprovedLink(item){
  if(!(await currentAdmin()))throw Error('Admin sign-in required.');
  const {row}=item;
  const [fresh,students]=await Promise.all([getDoc(row.ref),getDocs(collection(db,'students'))]);
  if(!fresh.exists()||fresh.data().status!=='Approved')throw Error('Form changed. Refresh and review.');
  const form=fresh.data();
  const candidates=students.docs.filter(d=>samePerson(form,d.data())||
   (form.studentId&&d.id===form.studentId)||(form.studentCode&&d.data().studentCode===form.studentCode)||d.data().existingStudentRequestId===row.id);
  if(candidates.length!==1)throw Error('Expected one existing official student; found '+candidates.length+'. Review the old register before restoring.');
  const target=candidates[0],student=target.data();
  if(!samePerson(form,student)||!/^ALIA[0-9]{5}$/.test(String(student.studentCode||''))||
   (form.studentCode&&form.studentCode!==student.studentCode)||(form.studentId&&form.studentId!==target.id))
   throw Error('Identity or original ID mismatch. No records changed.');
  if(groupCourse(form.course)!==groupCourse(student.course))throw Error('Student belongs to another course. Do not replace the primary course; use additional enrollment review.');
  if(!confirm('Verify this student against the Academy register. Link the approved form to '+student.studentCode+' without changing their course, fees or attendance?'))return;
  await runTransaction(db,async tx=>{
   const request=await tx.get(row.ref),record=await tx.get(target.ref);
   if(!request.exists()||request.data().status!=='Approved'||!record.exists()||!samePerson(request.data(),record.data())||
    record.data().studentCode!==student.studentCode||groupCourse(request.data().course)!==groupCourse(record.data().course)||
    (request.data().studentId&&request.data().studentId!==target.id)||(request.data().studentCode&&request.data().studentCode!==student.studentCode))
    throw Error('Records changed. Refresh and verify again.');
   tx.update(row.ref,{studentId:target.id,studentCode:student.studentCode,reconciledAt:serverTimestamp(),reconciledByUid:auth.currentUser.uid});
  });
  await refreshRequests();
 }
 async function syncArabicApproved(page,button,status){
  if(!(await currentAdmin()))return;
  button.disabled=true;
  try{
   const [courseSnap,requestSnap,studentSnap]=await Promise.all([getDocs(collection(db,'courses')),getDocs(collection(db,'existingStudentRequests')),getDocs(collection(db,'students'))]);
   const published=courseSnap.docs.filter(d=>d.data().published===true&&pronunciationGroupKey(d.id,new Map([[d.id,d.data().name]]))==='arabic-pronunciation');
   if(published.length!==1)throw Error('Expected exactly one published Arabic Pronunciation course. No records changed.');
   const canonical=published[0].id,courseData=published[0].data();
   const names=new Map(courseSnap.docs.map(d=>[d.id,d.data().name]));
   const group=v=>pronunciationGroupKey(v,names);
   const forms=requestSnap.docs.filter(d=>d.data().status==='Approved'&&group(d.data().course)==='arabic-pronunciation');
   const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v&&v<=new Date(Date.now()+330*60000).toISOString().slice(0,10);
   const inactive=s=>['inactive','completed','archived','rejected','withdrawn','deleted','suspended'].includes(String(s.state||'').toLowerCase())||s.recordStatus==='archived';
   const candidates=[],blocked=[],already=new Set();
   for(const form of forms){
    const f=form.data(),matches=studentSnap.docs.filter(d=>d.id===f.studentId||d.data().studentCode===f.studentCode||samePerson(f,d.data()));
    const match=matches.length===1?matches[0]:null,s=match?.data();
    if(!s||match.id!==f.studentId||!/^ALIA[0-9]{5}$/.test(String(f.studentCode||''))||s.studentCode!==f.studentCode||!samePerson(f,s)||inactive(s)){blocked.push((f.studentCode||form.id)+': identity, link or active status needs review');continue}
    if(group(s.course)==='arabic-pronunciation'||verifiedArabicEnrollment(s,names)){already.add(match.id);continue}
    const extras=Array.isArray(s.additionalEnrollments)?s.additionalEnrollments:[],prior=extras.filter(e=>group(e.course)==='arabic-pronunciation');
    if(prior.length>1||prior.some(e=>e.state!=='Pending activation')||!validDate(f.joiningDate)||f.batch||courseData.batchEnabled===true){blocked.push(f.studentCode+': existing enrollment, date or batch requires review');continue}
    candidates.push({form,match,code:f.studentCode});
   }
   const counts=new Map();for(const c of candidates)counts.set(c.match.id,(counts.get(c.match.id)||0)+1);
   const safe=candidates.filter(c=>counts.get(c.match.id)===1);
   for(const c of candidates.filter(c=>counts.get(c.match.id)>1))blocked.push(c.code+': multiple approved forms for same student');
   const plan=forms.length+' approved forms; '+already.size+' already enrolled; '+safe.length+' verified additional enrollments can be linked; '+blocked.length+' forms need manual review.';
   status.textContent=plan+(blocked.length?' '+blocked.join(' | '):'');
   if(!safe.length)return;
   if(!confirm(plan+' Preserve original primary course, ALIA ID and fees. Link these verified additional enrollments?'))return;
   let done=0;const failures=[];
   for(const c of safe){
    try{
     await runTransaction(db,async tx=>{
      const studentRef=doc(db,'students',c.match.id),catalogRef=doc(db,'courses',canonical);
      const [req,student,catalog]=await Promise.all([tx.get(c.form.ref),tx.get(studentRef),tx.get(catalogRef)]);
      if(!req.exists()||!student.exists()||!catalog.exists())throw Error('Record unavailable');
      const f=req.data(),s=student.data(),cat=catalog.data();
      if(f.status!=='Approved'||f.studentId!==c.match.id||f.studentCode!==c.code||s.studentCode!==c.code||!samePerson(f,s)||inactive(s)||group(f.course)!=='arabic-pronunciation'||cat.published!==true||cat.batchEnabled===true||f.batch||!validDate(f.joiningDate))throw Error('Records changed');
      if(group(s.course)==='arabic-pronunciation'||verifiedArabicEnrollment(s,names))return;
      const extras=Array.isArray(s.additionalEnrollments)?s.additionalEnrollments:[],prior=extras.filter(e=>group(e.course)==='arabic-pronunciation');
      if(prior.length>1||prior.some(e=>e.state!=='Pending activation'))throw Error('Conflicting additional enrollment');
      const entry={...(prior[0]||{}),course:canonical,batch:'',courseYear:0,joiningDate:f.joiningDate,state:'Active',source:'approved-existing-student-form',requestId:c.form.id,verifiedAt:new Date().toISOString(),verifiedBy:auth.currentUser.uid};
      tx.update(studentRef,{additionalEnrollments:[...extras.filter(e=>group(e.course)!=='arabic-pronunciation'),entry]});
      tx.update(c.form.ref,{reconciledAt:serverTimestamp(),reconciledByUid:auth.currentUser.uid});
     });
     done++;
    }catch(e){failures.push(c.code+': '+e.message)}
   }
   await refreshRequests();
   if(typeof onEnrollmentSync==='function')await onEnrollmentSync();
   status.textContent='Verified additional enrollments linked: '+done+' / '+safe.length+'. '+(failures.length?failures.join(' | '):'Primary courses and original ALIA IDs preserved.')+' '+(blocked.length?blocked.join(' | '):'');
   info.textContent=status.textContent;
   // Refresh recreates the detail DOM; show the result in its current panel.
   const current=pageDom(page,'Students');current.prepend?.(label('Repair result',status.textContent));
  }catch(e){status.textContent='Repair failed: '+e.message}finally{button.disabled=false}
 }
 function rowsForPage(page){
  return cachedRequests.filter(item=>page.bucket==='pending'
   ?item.bucket==='pending'||item.bucket==='duplicate-check'
   :item.bucket===page.bucket);
 }
 function renderRequestCard(item){
  const {row,data,match,syncError}=item;
  const card=document.createElement('article');card.className='record';
  const heading=document.createElement('h4');
  heading.textContent='📩 '+String(data.name||'Student')+' · '+String(data.status||'Pending Review');
  card.append(heading);
  card.append(
   label('Request reference','ESR-'+row.id.slice(0,12).toUpperCase()),
   label('Original Academy joining date',data.joiningDate),
   label('Claimed current class',fullCourseLabel(data.course)+
    (data.courseYear?' · Year '+data.courseYear:'')+(data.batch?' · '+data.batch:'')),
   label('Parent / Guardian',data.guardian),
   label('DOB',data.dob),label('Contact',data.phone),
   label('Email (optional)',data.email||'Not provided'),
   label('Address',data.address),
   label('Outside Academy Education',
    data.educationLevel==='school'?'School · '+String(data.schoolStandard||'Standard not submitted'):
    data.educationLevel==='college'?'College · '+String(data.collegeCourse||'Degree not submitted')+
     (data.collegeYear?' · Year '+data.collegeYear:''):
    data.educationLevel==='not-studying'?'Not currently studying outside Madrasa':'Not provided'),
   label('School / College Name',data.institutionName||'Not provided')
  );
  if(data.notes)card.append(label('Notes',data.notes));
  if(data.submittedAt?.toDate)card.append(label('Submitted at',data.submittedAt.toDate().toLocaleString('en-IN')));
  if(isProfilePhoto(data.photoData)){
   const img=document.createElement('img');
   img.src=data.photoData;img.alt='Photo uploaded for '+String(data.name||'student');
   img.style.cssText='display:block;width:80px;height:80px;object-fit:cover;border-radius:8px';
   card.append(img);
  }
  if(syncError)card.append(label('⚠ Approval sync error',syncError));
  if(data.status==='Approved'){
   card.append(label('Issued Student ID',data.studentCode||'See linked official student record'));
   const audit=approvedLink(item);
   card.append(label('Enrollment verification',audit.status));
   if(audit.student)card.append(label('Current official course',fullCourseLabel(audit.student.data.course)+(audit.student.data.batch?' · '+audit.student.data.batch:'')),label('Current official Student ID',audit.student.data.studentCode||'Not assigned'));
   if(!audit.active){
    card.append(label('Action','Review the existing student record and original register before making any changes. Do not create a duplicate student.'));
    const status=document.createElement('p');status.setAttribute?.('role','status');
    if(audit.status==='Review student ID link'||audit.status==='No verified official student record'){
     const b=button('Verify & Link Existing Student',async()=>{b.disabled=true;try{await repairApprovedLink(item);status.textContent='Link verified.'}catch(e){status.textContent=e.message}finally{b.disabled=false}},false);
     card.append(b);
    }
    if(audit.status==='No verified official student record'&&typeof onRecoverApproved==='function'){
     const b=button('Review Missing Record for Recovery',async()=>{b.disabled=true;try{await onRecoverApproved(row.id,data)}catch(e){status.textContent=e.message}finally{b.disabled=false}});
     card.append(b);
    }
    if(audit.status==='No verified official student record'&&/^ALIA[0-9]{5}$/.test(String(data.studentCode||''))){
     const remove=button('Delete Orphan Test Form',async()=>{remove.disabled=true;try{await deleteOrphanTestForm(item)}catch(e){status.textContent=e.message}finally{remove.disabled=false}},false);
     remove.style.color='#a72b24';card.append(remove);
    }
    card.append(status);
   }
  }else if(data.status==='Rejected'||data.status==='Duplicate'){
   if(data.status==='Duplicate')
    card.append(label('Linked Student ID',data.studentCode||data.studentId||'Check official record'));
  }else if(data.status==='Pending Review'){
   const actions=document.createElement('div');actions.className='actions';
   if(match?.kind==='possible-duplicate'){
    const found=match.record;
    card.append(label('⚠ Possible duplicate: verify first',
     String(found.data.name||'Student')+' · '+String(found.data.studentCode||found.id)+
     ' · '+fullCourseLabel(found.data.course)+'. Confirm guardian, DOB and phone.'));
    actions.append(button('✓ Already Registered — Close Duplicate',async()=>{
     if(!confirm('Check the Academy register, DOB, guardian and phone first. Close this request as a duplicate of '+
       String(found.data.studentCode||found.id)+'? No student record or new ALIA ID will be created.'))return;
     try{
      const [requestNow,studentNow]=await Promise.all([
       getDoc(row.ref),getDoc(doc(db,'students',found.id))
      ]);
      const stillMatch=requestNow.exists()&&studentNow.exists()?
       matchingStudentForRequest(requestNow.data(),[{id:found.id,data:studentNow.data()}]):null;
      if(!requestNow.exists()||requestNow.data().status!=='Pending Review'||
       stillMatch?.kind!=='possible-duplicate')
       throw Error('Student or request changed. Refresh and verify again.');
      await updateDoc(row.ref,{
       status:'Duplicate',studentId:found.id,studentCode:studentNow.data().studentCode||'',
       reviewedAt:serverTimestamp(),reviewedByUid:auth.currentUser.uid
      });
      await refreshRequests();
     }catch(e){info.textContent='Could not close duplicate: '+(e.message||e)}
    },false));
   }else if(match?.kind==='ambiguous'){
    card.append(label('⚠ Multiple students share name and DOB',
     String(match.matches)+' possible official matches. Verify the register carefully.'));
   }
   actions.append(button('🔎 Review & Register in Student Editor',()=>{
    onReview(row.id,data);
   },false));
   actions.append(button('✕ Reject Request',async()=>{
    if(!confirm('Reject the registration for '+String(data.name||'Student')+
      '? No new student record will be created.'))return;
    try{
     const latest=await getDoc(row.ref);
     if(!latest.exists()||latest.data().status!=='Pending Review')
      throw Error('Request has changed. Refresh before rejecting.');
     await updateDoc(row.ref,{status:'Rejected',reviewedAt:serverTimestamp(),
      reviewedByUid:auth.currentUser?.uid||''});
     await refreshRequests();
    }catch(e){info.textContent='Could not reject request: '+(e.message||e)}
   }));
   card.append(actions);
  }
  const details=document.createElement('details');details.className='intake-form-row';
  const summary=document.createElement('summary');
  summary.textContent='👤 '+String(data.name||'Student')+' · '+
   String(data.studentCode||'ESR-'+row.id.slice(0,12).toUpperCase())+(data.status==='Approved'?(approvedLink(item).active?' · ✓ Verified active':' · Review needed'):'')+
   (match?.kind==='possible-duplicate'||match?.kind==='ambiguous'?' · ⚠ DUPLICATE CHECK':'');
  details.append(summary,card);
  return details;
 }
 function renderOnePage(page){
  const cards=pageDom(page,'Courses'),detail=pageDom(page,'Detail'),
   title=pageDom(page,'Title'),records=pageDom(page,'Students'),count=pageDom(page,'Count');
  const rows=rowsForPage(page);
  count.textContent=rows.length+' '+page.label.toLowerCase()+' form'+(rows.length===1?'':'s')+
   ' across '+cachedCourseIds.length+' course'+(cachedCourseIds.length===1?'':'s')+'.';
  cards.replaceChildren();
  for(const course of cachedCourseIds){
   const matches=rows.filter(item=>groupCourse(item.data.course)===course);
   const tile=document.createElement('button');tile.type='button';tile.className='intake-course-card';
   const name=document.createElement('span');name.className='intake-course-name';
   name.textContent='📚 '+fullCourseLabel(course);
   const number=document.createElement('span');number.className='intake-course-count';
   number.textContent=matches.length+' '+page.label.toLowerCase()+' form'+(matches.length===1?'':'s');
   if(page.bucket==='approved'&&matches.length){
    const audits=matches.map(approvedLink),active=new Set(audits.filter(x=>x.active).map(x=>x.student.id)).size;
    const review=audits.filter(x=>!x.active).length;
    number.textContent+=' · '+active+' verified active linked student'+(active===1?'':'s')+(review?' · '+review+' form(s) need review':'');
   }
   const hint=document.createElement('span');hint.className='intake-course-hint';
   hint.textContent='Tap to view '+page.label.toLowerCase()+' registrations →';
   tile.append(name,number,hint);
   tile.onclick=()=>{page.selectedCourse=course;renderOnePage(page)};
   cards.append(tile);
  }
  if(!cachedCourseIds.length){
   cards.append(label('No courses','No official course records available. Check Course Management.'));
  }
  if(page.selectedCourse!==null){
   const course=groupCourse(page.selectedCourse);
   const matches=rows.filter(item=>groupCourse(item.data.course)===course);
   cards.hidden=true;detail.hidden=false;
   title.textContent='📚 '+fullCourseLabel(course)+' · '+matches.length+' '+page.label.toLowerCase()+' forms';
   records.replaceChildren();
   if(page.bucket==='approved'&&course==='arabic-pronunciation'&&matches.length){const status=document.createElement('p');status.setAttribute?.('role','status');const repair=button('Repair & Sync Arabic Enrollments',()=>syncArabicApproved(page,repair,status),false);records.append(repair,status);}
   if(page.bucket==='approved'&&course==='childrens-quran-maktab'&&matches.some(item=>approvedLink(item).maktabCandidate)){const status=document.createElement('p');status.setAttribute?.('role','status');const verify=button('Verify Matching Maktab Records',()=>verifyMaktabLabels(page,verify,status),false);records.append(verify,status);}
   if(!matches.length)
    records.append(label('No forms','There are no '+page.label.toLowerCase()+' forms for this course.'));
   for(const item of matches)records.append(renderRequestCard(item));
  }else{
   cards.hidden=false;detail.hidden=true;records.replaceChildren();
  }
 }
 async function refreshRequests(){
  if(!(await currentAdmin()))return;
  for(const page of Object.values(pageState))
   pageDom(page,'Count').textContent='Refreshing '+page.label.toLowerCase()+' registrations…';
  try{
   const [snap,courseSnap,studentSnap]=await Promise.all([
    getDocs(collection(db,'existingStudentRequests')),
    getDocs(collection(db,'courses')),
    getDocs(collection(db,'students'))
   ]);
   cachedCourseNames=new Map(courseSnap.docs.filter(d=>d.data()?.name).map(d=>[
    d.id,academyCourseLabel(d.data().name)
   ]));
   const courses=new Set([...cachedCourseNames.keys()].map(groupCourse));
   const official=studentSnap.docs.map(d=>({id:d.id,data:d.data()}));cachedOfficial=official;
   cachedRequests=[];
   const sorted=snap.docs.sort((a,b)=>
    (b.data().submittedAt?.toMillis?.()||0)-(a.data().submittedAt?.toMillis?.()||0));
   for(const row of sorted){
    let data=row.data(),match=matchingStudentForRequest(data,official,row.id);
    let syncError='';
    // A verified student record explicitly referencing the request is proof
    // it was saved before the queue status update, so no new ALIA is issued.
    if(data.status==='Pending Review'&&match?.kind==='linked'){
     try{
      await updateDoc(row.ref,{
       status:'Approved',studentId:match.record.id,
       studentCode:match.record.data.studentCode||'',
       reviewedAt:serverTimestamp(),reviewedByUid:auth.currentUser.uid
      });
      data={...data,status:'Approved',studentId:match.record.id,
       studentCode:match.record.data.studentCode||''};
     }catch(error){
      syncError='Official student was saved, but request status sync failed: '+(error.message||error);
     }
    }
    courses.add(groupCourse(data.course));
    cachedRequests.push({row,data,match,syncError,bucket:requestReviewBucket(data.status,match)});
   }
   cachedCourseIds=[...courses].filter(x=>x!=='admission-form-config').sort((a,b)=>
    fullCourseLabel(a).localeCompare(fullCourseLabel(b)));
   for(const page of Object.values(pageState))renderOnePage(page);
  }catch(e){
   for(const page of Object.values(pageState))
    pageDom(page,'Count').textContent='Unable to load '+page.label.toLowerCase()+
      ' forms: '+(e.message||e);
  }
 }
 async function openPage(tab){
  const page=pageState[tab];if(!page)return;
  page.selectedCourse=null;
  await refreshRequests();
 }
 for(const page of Object.values(pageState)){
  pageDom(page,'Back').onclick=()=>{
   page.selectedCourse=null;renderOnePage(page);
  };
  pageDom(page,'Refresh').onclick=()=>refreshRequests();
 }

 refresh.onclick=()=>{refreshLinks();refreshRequests()};
 return {refresh:async()=>{await refreshLinks();await refreshRequests()},refreshRequests,openPage};
}
