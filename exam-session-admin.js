/* Course -> students -> subject-wise marks -> Save Class -> Publish All.
 * Drafts and roster snapshots are admin-only, and a server-side session status
 * gates every public result until all classes are committed successfully. */
import{collection,getDocs,getDoc,doc,setDoc,writeBatch,query,where,runTransaction,arrayUnion}
 from'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import{examStudentLookupKey}from'./exam-lookup.js';
import{maybePromoteStudent}from'./student-promotion.js';
import{makeExamCohorts,parseExamSubjects,displayExamSubjects,gradeExamSubjects,readyToPublish}from'./exam-session-core.js';

export function initExamSessionAdmin({db,auth,onPublication,onPromotion}={}){
 const $=id=>document.getElementById(id);
 const panel=$('courseExamPanel');
 if(!panel)return {load:async()=>{}};
 const status=(message,failed=false)=>{const e=$('courseExamStatus');e.textContent=message;e.style.color=failed?'#a12e3d':'#155440'};
 const option=(label,value)=>new Option(label,value);
 let students=[],courses=[],subjectLists=new Map(),sessions=[],results=[],session=null,cohort=null,busy=false;
 const byStudent=id=>students.find(s=>s.id===id);
 const sessionDoc=id=>doc(db,'examSessions',id);
 const randomId=prefix=>prefix+[...crypto.getRandomValues(new Uint8Array(12))].map(n=>n.toString(16).padStart(2,'0')).join('');
 const recordsOf=()=>results.filter(r=>r.sessionId===session?.id);
 const cohortLabel=g=>[g.courseName,g.courseYear?'Year '+g.courseYear:'',g.batch].filter(Boolean).join(' · ');

 const make=(tag,caption)=>{const e=document.createElement(tag);if(caption!=null)e.textContent=caption;return e};
 const master=()=>auth.currentUser?.emailVerified&&['syedatheil40@gmail.com','alislaharabicacademy@gmail.com'].includes(auth.currentUser.email.toLowerCase());
 const setup=make('div');setup.className='fields';
 const title=$('courseExamTitle');
 title.closest('.fields').before(setup);
 const titleLabel=title.closest('label');
 const ordinals=['First','Second','Third','Fourth','Fifth','Sixth'];
 function hideField(label,hidden){
  label.hidden=hidden;
  label.style.display=hidden?'none':'';
 }
 hideField(titleLabel,true);
 function examLabel(e){
  return e.autoTitle&&e.cohorts?.length?e.cohorts[0].courseName+' · '+e.examTitle:e.examTitle;
 }
 function field(label){
  const box=make('label',label),sel=make('select');box.append(sel);setup.append(box);return sel;
 }
 const mode=field('Record type'),course=field('Course'),stage=field('Year'),term=field('Semester / month'),batchChoice=field('Batch');
 function options(sel,items,keep=false){
  const prior=sel.value;
  sel.replaceChildren(...items.map(([id,name])=>option(name,String(id))));
  if(keep&&items.some(([id])=>String(id)===prior))sel.value=prior;
 }
 options(mode,[['test','Testing • this tab only'],['official','Official • private draft']]);
 const monthly=()=>/maktab/i.test(course.value+' '+course.selectedOptions[0]?.text);
 const groupList=()=>makeExamCohorts(students.filter(s=>s.course===course.value&&(s.course!=='muballigha'||Number(s.courseYear)===Number(stage.value))),new Map(courses.map(c=>[c.id,c.name||c.id])));
 function batches(keep=false){
  const groups=groupList();
  options(batchChoice,[['*','All batches'],...groups.map(g=>[g.key,g.batch||'Unlabelled batch'])],keep);
  const year=Number(stage.value);
  options(term,monthly()?Array.from({length:12},(_,i)=>[i+1,new Intl.DateTimeFormat('en',{month:'long'}).format(new Date(2026,i,1))]):[year*2-1,year*2].map(i=>[i,'Semester '+i]),keep);
  updateTitle();
 }
 function updateTitle(){
  title.readOnly=monthly()||['alima','muallama','muballigha'].includes(course.value);
  hideField(titleLabel,title.readOnly);
  if(title.readOnly)title.value=monthly()
   ?term.selectedOptions[0].text+' Monthly Examination'
   :ordinals[Number(term.value)-1]+' Semester Examination';
  else if(title.dataset.previous==='auto')title.value='';
  title.dataset.previous=title.readOnly?'auto':'manual';
  hideField(term.parentElement,!title.readOnly);
  hideField(stage.parentElement,monthly()||!title.readOnly);
  $('courseExamCreate').textContent=mode.value==='test'?'Create test • no online save':'Create official draft';
 }
 function stages(keep=false){
  options(stage,(course.value==='alima'?[3]:course.value==='muballigha'?[1,2]:[1]).map(i=>[i,'Year '+i]),keep);
  batches(keep);
 }
 course.onchange=()=>stages();stage.onchange=()=>batches();term.onchange=mode.onchange=updateTitle;
 $('courseExamFinal').checked=false;
 $('courseExamFinal').closest('label').hidden=true;
 $('courseExamFinal').closest('label').style.display='none';
 panel.querySelector('h3').textContent='Semester & monthly examinations';
 panel.querySelector('p').textContent='Choose a course and batch. Testing uses only this page and clears on reload. Official drafts stay private until release. Course completion requires separate review.';
 const trials=[],trialMarks=[];
 function populate(){
  const choices=new Map(courses.map(c=>[c.id,c.name||c.id]));
  for(const s of students)if(s.course&&!choices.has(s.course))choices.set(s.course,s.course);
  options(course,[...choices],true);if(course.value)stages(true);
 }
 function changeLog(e,action){
  return [...(e.history||[]),{action,uid:auth.currentUser.uid,at:new Date().toISOString()}].slice(-50);
 }
 function keyFor(e,g){return 'ALIA:marks:'+auth.currentUser.uid+':'+e.id+':'+g.key}
 function cache(){
  if(!cohort||!session||session.status!=='draft'||session.testing)return;
  const table=$('courseExamStudentRows');
  try{
   if(!table.dataset.subjectSchema)return;
   const rows=[...table.querySelectorAll('tr[data-student-id]')].map(r=>[r.dataset.studentId,r.querySelector('select').value,[...r.querySelectorAll('input')].map(x=>x.value)]);
   sessionStorage.setItem(keyFor(session,cohort),JSON.stringify({version:cohort.savedAt||session.createdAt,schema:table.dataset.subjectSchema,rows}));
   status('Autosaved in this tab. Save Class to update the official draft.');
  }catch{status('Tab autosave unavailable. Save this class before leaving.',true)}
 }
 $('courseExamStudentRows').addEventListener('input',cache);
 function restore(){
  if(!cohort||!session||session.testing||session.status!=='draft')return;
  try{
   const entry=JSON.parse(sessionStorage.getItem(keyFor(session,cohort))||'null');
   if(!entry)return;
   if(entry.version!==(cohort.savedAt||session.createdAt)){status('A newer draft exists. Older tab changes were not restored.',true);return}
   const table=$('courseExamStudentRows');
   if(entry.schema!==table.dataset.subjectSchema){
    editor.value=displayExamSubjects(JSON.parse(entry.schema));showSubjects();renderClassRows();
   }
   const saved=new Map(entry.rows.map(([id,state,scores])=>[id,{state,scores}]));
   for(const row of table.querySelectorAll('tr[data-student-id]')){
    const v=saved.get(row.dataset.studentId);if(!v)continue;
    row.querySelector('select').value=v.state;
    row.querySelectorAll('input').forEach((x,i)=>x.value=v.scores[i]);
    row.dispatchEvent(new Event('input'));
   }
   status('Restored unsaved tab marks. Review and save before publication.');
  }catch{status('Could not restore tab marks.',true)}
 }
 function checkRelease(e,rows){
  const visible=rows.filter(x=>!x.exception);
  const groups=e.cohorts.map(g=>({...g,studentIds:g.studentIds.filter(id=>!rows.some(r=>r.sessionId===e.id&&r.cohortKey===g.key&&r.studentId===id&&['AB','Withheld'].includes(r.exception)))})).filter(g=>g.studentIds.length);
  if(!groups.length)return {ready:false,total:0,completed:0,problems:['No student marks to publish.']};
  const report=readyToPublish({...e,cohorts:groups},visible);
  if(rows.some(r=>r.exception&&r.published))return {...report,ready:false,problems:['Check withheld results']};
  return report;
 }
 function action(box,label,fn){
  const b=make('button',label);b.type='button';b.className='secondary';b.style.margin='4px';
  b.onclick=async()=>{if(busy)return;b.disabled=true;try{await fn()}catch(e){status(e.message,true);alert(e.message)}finally{b.disabled=false}};
  box.append(b);
 }
 function reportTools(box,e){
  const rows=recordsOf().slice().sort((a,b)=>a.cohortKey.localeCompare(b.cohortKey)||Number(b.percent||0)-Number(a.percent||0));
  const values=[['Batch','Student ID','Name','Subject marks','Total','Maximum','Percentage','Grade','Status','Rank'],...rows.map(r=>[r.batch,r.studentCode,r.studentName,r.subjects.map(s=>s.name+' '+s.score+'/'+s.max).join(' · '),r.total,r.maxTotal,r.percent,r.grade,r.exception||(r.passed?'PASS':'REVIEW'),r.rank])];
  const preview=make('details'),summary=make('summary','Preview saved marks · '+rows.length+' · Pending '+(e.cohorts.reduce((n,g)=>n+g.studentIds.length,0)-rows.length));
  preview.append(summary);box.append(preview);
  const table=make('table');table.className='course-exam-table';
  for(const [i,line] of values.entries()){
   const tr=make('tr');for(const value of line)tr.append(make(i?'td':'th',value??'—'));table.append(tr);
  }
  const wrap=make('div');wrap.style.overflow='auto';wrap.append(table);preview.append(wrap);
  if(rows.length){
   action(box,'Print / Save PDF',()=>{
    const w=window.open('','_blank');if(!w)throw Error('Allow print popups.');
    w.document.title=e.examTitle;
    w.document.body.append(make('style','@page{size:A4 landscape}body{font:12px sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:5px}tr{break-inside:avoid}'),make('h2','Al Islah Arabic Academy · '+(e.testing?'SAMPLE':e.status.toUpperCase())),make('p',examLabel(e)+' · '+e.academicYear+' · '+e.examDate),table.cloneNode(true));
    w.print();
   });
   action(box,'Excel CSV',()=>{
    const csv=values.map(row=>row.map(v=>{let s=String(v??'');if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n');
    const a=make('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download=(e.testing?'SAMPLE-':'')+e.id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
   });
  }
  if(e.testing){
   action(box,'Reset all tests',async()=>{
    if(!confirm('Clear all test exams in this tab?'))return;
    trials.length=trialMarks.length=0;await refresh(false);
   });return;
  }
  if(e.history?.length){
   const log=make('details');log.append(make('summary','Exam history'));
   for(const item of e.history)log.append(make('p',item.at+' · '+item.action+' · '+item.uid));box.append(log);
  }
  if(e.status==='draft')action(box,'Discard tab changes',()=>{
   if(!confirm('Discard unsaved marks for this examination on this tab?'))return;
   e.cohorts.forEach(g=>sessionStorage.removeItem(keyFor(e,g)));selectCohort();
  });
  if(e.status==='published'&&/^S[246]$/.test(e.period||'')){
   const needed=e.period==='S6'?['S5','S6']:e.period==='S4'?['S1','S2','S3','S4']:['S1','S2'];
   const review=make('details');review.append(make('summary','Semester completion review · '+needed.join(' + ')));box.append(review);
   for(const row of rows.filter(r=>!r.exception)){
    const matches=needed.map(p=>results.filter(x=>x.studentId===row.studentId&&x.courseId===row.courseId&&x.period===p&&x.published&&
     (p===e.period?x.sessionId===e.id:x.examDate<=e.examDate&&((e.period==='S4'&&['S1','S2'].includes(p))?parseInt(x.academicYear)===parseInt(e.academicYear)-1:x.academicYear===e.academicYear))&&
     sessions.some(owner=>owner.id===x.sessionId&&owner.status==='published')));
    const line=make('p',row.studentName+' · '+needed.map((p,i)=>p+' '+(matches[i].length===1?matches[i][0].percent+'%':matches[i].length?'check duplicates':'pending')).join(' · '));
    review.append(line);
    if(matches.every(m=>m.length===1&&m[0].passed)){
     const label=e.period==='S6'?'Aalima Sanad':e.period==='S4'?'Muballigha Sanad':row.courseId==='muallama'?'Muallama Sanad':'Year 1 review';
     line.append(' · '+label+' · Principal review required');
     const print=()=>{const w=window.open('','_blank');if(!w)return;
      w.document.title='Semester review';w.document.body.append(make('h2','Al Islah Arabic Academy'),make('h3',label+' · Approval sheet'),make('p',row.studentName+' · '+row.studentCode+' · '+e.academicYear));
      for(const [r] of matches)w.document.body.append(make('h4',r.examTitle+' · '+r.total+'/'+r.maxTotal+' · '+r.percent+'%'),make('p',r.subjects.map(x=>x.name+' '+x.score+'/'+x.max).join(' · ')));
      w.document.body.append(make('p','Principal decision ____________________     Signature ______________     Date __________'));w.print()};
     action(line,'Print approval sheet',print);
    }
   }
  }
  if(!master())return;
  if(e.status==='draft'&&!rows.length)action(box,'Edit date & pass mark',async()=>{
   const date=prompt('Exam date YYYY-MM-DD',e.examDate);if(!date)return;
   const pct=prompt('Pass percentage',e.passPercent);if(!pct)return;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+pct)||+pct<0||+pct>100)throw Error('Check date and pass mark');
   await runTransaction(db,async tx=>{
    const ref=sessionDoc(e.id),live=await tx.get(ref);
    if(live.data()?.updatedAt!==e.updatedAt||live.data()?.status!=='draft')throw Error('Refresh before editing.');
    tx.update(ref,{examDate:date,passPercent:+pct,updatedAt:new Date().toISOString(),history:changeLog(e,'Changed date / pass mark')});
   });await refresh();
  });
  if(['published','draft'].includes(e.status))action(box,e.status==='published'?'Unpublish exam':'Delete examination',async()=>{
   const deleting=e.status==='draft';
   if(!confirm((deleting?'Permanently delete this draft and its '+rows.length+' saved records?':'Hide this examination and unlock corrections? Prior promotions will not be reversed.')+'\n'+e.examTitle+' · '+e.academicYear+'\n'+e.cohorts.map(cohortLabel).join('\n')))return;
   if(deleting&&prompt('Type DELETE to permanently remove this exam')!=='DELETE')return;
   if(rows.length>450)throw Error('Too many rows for one atomic update.');
   busy=true;
   try{
    await runTransaction(db,async tx=>{
     const ref=sessionDoc(e.id),live=await tx.get(ref),notice=await tx.get(doc(db,'examAnnouncements','current'));
     if(!live.exists()||live.data().updatedAt!==e.updatedAt||live.data().status!==e.status)throw Error('Refresh before changing this exam.');
     const docs=await Promise.all(rows.map(r=>tx.get(doc(db,'examResults',r.id))));
     if(docs.some(d=>d.data()?.sessionId!==e.id||deleting&&d.data().published))throw Error('Result status changed. Refresh.');
     const now=new Date().toISOString();
     for(const d of docs)if(deleting)tx.delete(d.ref);else tx.update(d.ref,{published:false,updatedAt:now});
     if(notice.data()?.sessionId===e.id)tx.update(notice.ref,{visible:false});
     if(deleting)tx.delete(ref);else tx.update(ref,{status:'draft',updatedAt:now,history:changeLog(e,'Unpublished')});
    });
    await refresh();await onPublication?.();
   }finally{busy=false;panel.inert=false;renderSummary()}
  });
 }
 function courseSubjects(g){
  if(g.subjects?.length)return g.subjects;
  const saved=courses.find(x=>x.id===g.courseId);
  const years=window.AcademyCurriculum?.years(g.courseId,saved)||[];
  const year=years.find(r=>Number(r.year)===g.courseYear&&r.subjects?.length);
  // Year-specific approved curriculum takes priority over teacher assignment catalog.
  const listed=year?.subjects?.length?year.subjects:subjectLists.get(g.courseId)||[];
  return listed.slice(0,30).map(name=>({name,max:100}));
 }
 function renderSessions(){
  const el=$('courseExamSession');
  const prior=session?.id||el.value;
  el.replaceChildren(option('— Choose exam or create a new exam —',''));
  for(const e of sessions){
   const progress=e.status==='published'?'✅ PUBLISHED':e.status==='publishing'?'⏳ Publishing':'📝 Draft';
   el.add(option((e.testing?'TEST · ':'')+progress+' · '+examLabel(e)+' · '+e.academicYear+' · '+e.examDate,e.id));
  }
  if(sessions.some(x=>x.id===prior))el.value=prior;
  else el.value='';
 }
 function renderSummary(){
  const box=$('courseExamOverview');box.replaceChildren();
  if(!session){box.textContent='Choose a saved examination or create a new one above.';$('courseExamPublishAll').disabled=true;return}
  const report=checkRelease(session,recordsOf());
  const summary=document.createElement('p');
  summary.textContent=[examLabel(session),session.academicYear,session.examDate,
   'Status: '+String(session.status).toUpperCase(),
   'Saved: '+report.completed+'/'+report.total+' student marks',
   'Classes: '+session.cohorts.length].join('  ·  ');
  box.append(summary);
  const grid=document.createElement('div');grid.className='exam-cohort-grid';
  for(const g of session.cohorts){
   const count=g.studentIds.filter(id=>recordsOf().some(r=>r.cohortKey===g.key&&r.studentId===id)).length;
   const b=document.createElement('button');b.type='button';
   b.className='secondary exam-cohort-chip';
   b.textContent=cohortLabel(g)+'  ·  '+count+'/'+g.studentIds.length+(count===g.studentIds.length?' ✓':' pending');
   b.onclick=()=>{$('courseExamClass').value=g.key;selectCohort()};
   grid.append(b);
  }
  box.append(grid);reportTools(box,session);
  if(report.problems.length){
   const note=document.createElement('p');note.className='section-note';
   note.textContent='Publication blocked until every student in every class has complete saved marks. '+report.problems.slice(0,3).join(' | ')+(report.problems.length>3?' …':'');
   box.append(note);
  }
  $('courseExamPublishAll').disabled=busy||session.testing||session.status==='published'||(!report.ready&&session.status!=='publishing');
  $('courseExamPublishAll').textContent=session.status==='publishing'?'↻ Resume & Finish Publishing':session.testing?'Testing • publication disabled':'Publish selected exam';
 }
 function renderClassSelector(){
  const el=$('courseExamClass'),prior=cohort?.key||el.value;
  el.replaceChildren(option('— Select a course / class —',''));
  for(const g of session?.cohorts||[])el.add(option(cohortLabel(g)+' ('+g.studentIds.length+' students)',g.key));
  if(session?.cohorts.some(g=>g.key===prior))el.value=prior;else el.value='';
 }
 function createInput(type,value,name,max=100000){
  const input=document.createElement('input');input.type=type;input.className='course-exam-mark';
  input.value=value??'';input.name=name;
  if(type==='number'){input.min='0';input.max=String(max);input.step='any';input.inputMode='decimal';}
  return input;
 }
 function dataForClass(){
  const map=new Map();
  for(const r of recordsOf())if(r.cohortKey===cohort.key)map.set(r.studentId,r);
  return map;
 }
 function renderClassRows(keepValues=false){
  const table=$('courseExamStudentRows');
  const prior=new Map(),priorSubjects=JSON.parse(table.dataset.subjectSchema||'[]');
  if(keepValues)for(const row of table.querySelectorAll('[data-student-id]')){
   const marks=new Map();
   [...row.querySelectorAll('input.course-exam-mark')].forEach((input,i)=>{
    const old=priorSubjects[i];if(old)marks.set(old.name+'|'+old.max,input.value);
   });
   marks.state=row.querySelector('select').value;prior.set(row.dataset.studentId,marks);
  }
  table.replaceChildren();delete table.dataset.subjectSchema;
  if(!cohort)return;
  let subjects;
  try{subjects=parseExamSubjects($('courseExamSubjects').value)}
  catch(e){table.textContent='Set valid class subjects above, then select Prepare Subject Columns. '+e.message;return}
  table.dataset.subjectSchema=JSON.stringify(subjects);
  const header=document.createElement('tr');
  for(const label of ['Student / ALIA ID',...subjects.map(s=>s.name+' (/'+s.max+')'),'Total / Grade']){
   const th=document.createElement('th');th.textContent=label;header.append(th);
  }
  const thead=document.createElement('thead');thead.append(header);table.append(thead);
  const tbody=document.createElement('tbody'),saved=dataForClass();
  for(const studentId of cohort.studentIds){
   const st=byStudent(studentId),old=saved.get(studentId);
   const tr=document.createElement('tr');tr.dataset.studentId=studentId;
   const cell=document.createElement('th');cell.scope='row';
   cell.textContent=(st?.name||'Student not found')+' · '+(st?.studentCode||'No ALIA ID');tr.append(cell);
   const state=make('select');state.setAttribute('aria-label','Exam status '+(st?.name||studentId));
   options(state,[['','Marks'],['AB','Absent (AB)'],['Withheld','Withheld']]);
   state.value=prior.get(studentId)?.state??old?.exception??'';state.disabled=session.status!=='draft';cell.append(state);
   const previous=prior.get(studentId);
   const values=subjects.map(s=>previous?.get(s.name+'|'+s.max)??old?.subjects?.find(x=>x.name===s.name&&x.max===s.max)?.score??'');
   for(let i=0;i<subjects.length;i++){
    const td=document.createElement('td'),input=createInput('number',values[i],studentId+':'+i,subjects[i].max);
    input.setAttribute('aria-label',(st?.name||studentId)+' · '+subjects[i].name);
    td.append(input);tr.append(td);
   }
   const grade=document.createElement('td');grade.className='exam-row-grade';tr.append(grade);
   const calculate=()=>{
    for(const x of tr.querySelectorAll('input'))x.disabled=!!state.value||session.status!=='draft';
    if(state.value){grade.textContent=state.value+' · Private';return}
    try{
     const scores=[...tr.querySelectorAll('input.course-exam-mark')].map(x=>x.value);
     const result=gradeExamSubjects(subjects,scores,session.passPercent);
     grade.textContent=result.total+'/'+result.maxTotal+' · '+result.percent+'% · '+result.grade+' · '+(result.passed?'PASS':'REVIEW');
    }catch{grade.textContent='Marks incomplete'}
   };
   tr.addEventListener('input',calculate);calculate();tbody.append(tr);
  }
  table.append(tbody);
  status('Enter every student’s '+subjects.length+' subject marks. Save this class as a private draft before publishing.');
 }
 const subjectMenu=document.createElement('fieldset');
 const editor=$('courseExamSubjects');
 editor.closest('label').before(subjectMenu);
 const toolsBox=make('div');
 $('courseExamPrepare').after(toolsBox);
 function transfer(){
  toolsBox.replaceChildren();
  if(!cohort||session.testing||session.status!=='draft')return;
  const subject=make('select');subject.setAttribute('aria-label','Teacher subject');
  const table=$('courseExamStudentRows');
  const schema=JSON.parse(table.dataset.subjectSchema||'[]');
  if(!schema.length)return;
  options(subject,schema.map((s,i)=>[i,s.name]));
  toolsBox.append(make('p','Teacher entry · Send one private template only to the assigned teacher. Import the returned file and review before saving.'),subject);
  action(toolsBox,'Get teacher template',()=>{
   const data={exam:session.id,title:session.examTitle,group:cohort.key,subject:schema[subject.value],rows:cohort.studentIds.map(id=>({id,name:byStudent(id)?.name||id}))};
   const a=make('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='Exam-template.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  });
  const file=make('input');file.type='file';file.accept='.json';file.setAttribute('aria-label','Returned teacher marks');toolsBox.append(file);
  action(toolsBox,'Review & import marks',async()=>{
   const f=file.files[0];if(!f||f.size>1000000)throw Error('Select the returned JSON file.');
   const v=JSON.parse(await f.text()),i=Number(subject.value),s=schema[i];
   if(session?.status!=='draft'||session.id!==v.exam||cohort.key!==v.group||s.name!==v.subject.name||s.max!==v.subject.max||!Array.isArray(v.rows)||v.rows.length!==cohort.studentIds.length)throw Error('Exam, batch or subject mismatch.');
   const scores=new Map(v.rows.map(r=>[r.id,r.score]));
   const changes=[...table.querySelectorAll('tr[data-student-id]')].map(row=>{
    const n=scores.get(row.dataset.studentId);
    if(!Number.isFinite(n)||n<0||n>s.max)throw Error('Missing or invalid score.');
    return [row.querySelectorAll('input')[i],n];
   });
   if(!confirm('Replace '+changes.length+' marks for '+s.name+' in this form? Verify the sender separately. Review before saving.'))return;
   for(const [input,n] of changes){input.value=n;input.closest('tr').dispatchEvent(new Event('input'))}
   cache();
  });
 }
 function showSubjects(){
  subjectMenu.replaceChildren();
  subjectMenu.hidden=!cohort||session?.status!=='draft';
  if(subjectMenu.hidden)return;
  let selected=[];
  try{if(editor.value.trim())selected=parseExamSubjects(editor.value)}
  catch(e){subjectMenu.textContent=e.message;return}
  const all=new Map([...courseSubjects({...cohort,subjects:[]}),...courseSubjects(cohort),...selected].map(s=>[s.name,s]));
  const title=document.createElement('legend');
  title.textContent='Exam subjects · '+selected.length+' selected';
  subjectMenu.append(title);
  const options=[];
  for(const item of all.values()){
   const label=document.createElement('label'),box=document.createElement('input');
   box.type='checkbox';box.checked=selected.some(s=>s.name===item.name);
   box.style.width='auto';label.style.cssText='display:inline-flex;align-items:center;gap:7px;padding:10px';
   label.append(box,item.name+' / '+item.max);subjectMenu.append(label);
   options.push({box,item});
  }
  function sync(){
   const picked=options.filter(x=>x.box.checked).map(x=>x.item);
   editor.value=displayExamSubjects(picked);
   title.textContent='Exam subjects · '+picked.length+' selected · Max '+picked.reduce((n,x)=>n+Number(x.max),0);
   status('Click Prepare Subject Columns to apply. Removed columns will lose unsaved marks.');
  }
  for(const {box} of options)box.onchange=sync;
  for(const on of [true,false]){
   const b=document.createElement('button');b.type='button';b.className='secondary';
   b.textContent=on?'Select all':'Clear selection';
   b.onclick=()=>{for(const {box} of options)box.checked=on;sync()};
   subjectMenu.append(b);
  }
 }
 editor.addEventListener('change',showSubjects);
 function selectCohort(){
  cohort=session?.cohorts.find(c=>c.key===$('courseExamClass').value)||null;
  const body=$('courseExamStudentRows');
  body.replaceChildren();
  $('courseExamSubjects').value=cohort?displayExamSubjects(courseSubjects(cohort)):'';
  $('courseExamEditor').hidden=!cohort;
  showSubjects();if(cohort){renderClassRows();restore();transfer()}
  $('courseExamSaveClass').disabled=busy||session?.status!=='draft';
  $('courseExamSubjects').readOnly=session?.status!=='draft';
  $('courseExamPrepare').disabled=session?.status!=='draft';
 }
 function selectSession(){
  session=sessions.find(s=>s.id===$('courseExamSession').value)||null;
  cohort=null;
  renderClassSelector();selectCohort();renderSummary();
 }
 function createSessionRecord(){
  if(course.value)updateTitle();
  const examTitle=$('courseExamTitle').value.trim(),examDate=$('courseExamDate').value;
  const academicYear=$('courseExamYear').value.trim(),passPercent=Number($('courseExamPass').value);
  if(!examTitle||examTitle.length>120||!/^\d{4}-\d{2}-\d{2}$/.test(examDate)||!academicYear)
   throw Error('Enter examination name, date, and academic year.');
  if(!Number.isFinite(passPercent)||passPercent<0||passPercent>100)throw Error('Pass percentage must be 0 to 100.');
  if(!/^20\d\d\s*[-–—]\s*20\d\d$/.test(academicYear))throw Error('Enter an academic year such as 2026–2027.');
  if(!course.value)throw Error('Select a course.');
  const cohorts=groupList().filter(g=>batchChoice.value==='*'||g.key===batchChoice.value);
  const testing=mode.value==='test';
  const period=title.readOnly?(monthly()?'M':'S')+term.value:'custom:'+examTitle.toLowerCase();
  const cycle=academicYear.replace(/[–—]/g,'-').replace(/\s/g,'');
  if(sessions.some(e=>!!e.testing===testing&&e.academicYear.replace(/[–—]/g,'-').replace(/\s/g,'')===cycle&&
   (e.period===period||e.examTitle===examTitle)&&e.cohorts.some(g=>cohorts.some(c=>c.key===g.key))))throw Error('Exam already exists for this batch. Open the saved examination.');
  if(!cohorts.length)throw Error('No active or completed students with assigned courses were found.');
  if(cohorts.length>100)throw Error('Too many class groups for one exam. Please contact Academy administrator.');
  const id=randomId('EXAMSESSION-'),now=new Date().toISOString();
  return {id,testing,period,autoTitle:title.readOnly,history:changeLog({},'Created'),examTitle,examDate,academicYear,passPercent,
   finalForPromotion:false,
   status:'draft',cohorts,createdAt:now,updatedAt:now};
 }
 async function refresh(preserve=true){
  const current=preserve?session?.id||$('courseExamSession').value:'';
  const courseKey=cohort?.key||$('courseExamClass').value;
  const [ss,cs,sub,es,rs]=await Promise.all([
   getDocs(collection(db,'students')),getDocs(collection(db,'courses')),
   getDocs(collection(db,'classSubjects')),getDocs(collection(db,'examSessions')),
   getDocs(collection(db,'examResults'))
  ]);
  students=ss.docs.map(d=>({id:d.id,...d.data()}));
  courses=cs.docs.map(d=>({id:d.id,...d.data()}));
  subjectLists=new Map(sub.docs.map(d=>[d.id,Array.isArray(d.data().subjects)?d.data().subjects:[]]));
  sessions=es.docs.filter(d=>!d.data().slot).map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  results=rs.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.sessionId);
  sessions.unshift(...trials);results.push(...trialMarks);populate();renderSessions();
  if(current&&sessions.some(e=>e.id===current))$('courseExamSession').value=current;
  selectSession();
  if(courseKey&&session?.cohorts.some(c=>c.key===courseKey)){
   $('courseExamClass').value=courseKey;selectCohort();
  }
 }
 async function create(){
  if(busy)return;busy=true;$('courseExamCreate').disabled=true;
  try{
   const docData=createSessionRecord();
   if(!confirm('Create exam “'+examLabel(docData)+'” for '+docData.cohorts.length+' classes and '+docData.cohorts.reduce((n,g)=>n+g.studentIds.length,0)+' students? This freezes the exam roster.'))return;
   if(docData.testing)trials.push(docData);
   else await runTransaction(db,async tx=>{
    const locks=docData.cohorts.map(g=>sessionDoc('slot-'+encodeURIComponent(JSON.stringify([docData.academicYear.replace(/[–—]/g,'-').replace(/\s/g,''),docData.period,g.key]))));
    const slots=await Promise.all(locks.map(r=>tx.get(r)));
    for(const slot of slots)if(slot.exists()&&(await tx.get(sessionDoc(slot.data().owner))).exists())throw Error('Batch already registered for this period.');
    for(const ref of locks)tx.set(ref,{slot:true,owner:docData.id});
    tx.set(sessionDoc(docData.id),docData);
   });
   await refresh(false);$('courseExamSession').value=docData.id;selectSession();
   status(docData.testing?'Testing only · marks clear on reload. Select your class.':'✓ Examination created. Choose each course, enter its marks, and click Save Class Draft.');
  }catch(e){status('Unable to create examination: '+e.message,true)}
  finally{busy=false;$('courseExamCreate').disabled=false;renderSummary()}
 }
 async function saveClass(){
  if(busy||!session||!cohort)return;busy=true;panel.inert=true;$('courseExamSaveClass').disabled=true;
  try{
   const live=session.testing?{exists:()=>true,data:()=>session}:await getDoc(sessionDoc(session.id));
   if(!live.exists()||live.data().updatedAt!==session.updatedAt||live.data().status!=='draft')throw Error('Exam is no longer editable. Refresh and check status.');
   const schema=parseExamSubjects($('courseExamSubjects').value);
   if(JSON.stringify(schema)!==$('courseExamStudentRows').dataset.subjectSchema)
    throw Error('The subject list has changed. Click Prepare Subject Columns first and verify all marks again.');
   const rows=[...$('courseExamStudentRows').querySelectorAll('tr[data-student-id]')];
   if(rows.length!==cohort.studentIds.length||rows.some(row=>!cohort.studentIds.includes(row.dataset.studentId)))
    throw Error('Class student list changed. Reload this exam.');
   // Re-read Firestore before assigning result IDs, so retries after a partial
   // class save cannot create duplicate results for the same student.
   const priorSnap=session.testing?{docs:recordsOf().map(r=>({id:r.id,data:()=>r}))}:await getDocs(query(collection(db,'examResults'),where('sessionId','==',session.id)));
   const saved=new Map();
   for(const d of priorSnap.docs){
    const row={id:d.id,...d.data()};
    if(row.cohortKey!==cohort.key)continue;
    if(saved.has(row.studentId))throw Error('Duplicate saved result for '+row.studentId+'. Admin review required.');
    saved.set(row.studentId,row);
   }
   const now=new Date().toISOString(),payloads=[];
   for(const row of rows){
    const st=byStudent(row.dataset.studentId);
    if(!st)throw Error('Student has been deleted; cannot save marks for '+row.dataset.studentId);
    const scores=[...row.querySelectorAll('input.course-exam-mark')].map(x=>x.value);
    if(scores.length!==schema.length)throw Error('Subject columns changed. Prepare Subject Columns again.');
    let marks;
    const exception=row.querySelector('select').value;
    try{marks=exception?{exception,subjects:[],passed:false}:gradeExamSubjects(schema,scores,session.passPercent)}
    catch(e){throw Error(st.name+': '+e.message)}
    const old=saved.get(st.id);
    if(old?.published)throw Error('A published result cannot be replaced through draft entry.');
    const id=old?.id||randomId('RESULT-');
    payloads.push({id,studentId:st.id,studentCode:st.studentCode||'',studentName:st.name||'Student',
     course:cohort.courseName,courseId:cohort.courseId,courseYear:cohort.courseYear,batch:cohort.batch,
     examTitle:session.examTitle,examDate:session.examDate,academicYear:session.academicYear,
     passPercent:session.passPercent,finalForPromotion:session.finalForPromotion,
     sessionId:session.id,period:session.period||'',cohortKey:cohort.key,published:false,
     ...marks,createdAt:old?.createdAt||now,updatedAt:now});
   }
   // Each chunk is a Firestore transaction guarded by the session state.
   // The final chunk atomically saves the cohort's approved subject schema.
   // A concurrent publication cannot overwrite results after it acquires its lock.
   const updatedCohorts=session.cohorts.map(c=>c.key===cohort.key?{...c,subjects:schema,savedAt:now}:c);
   for(const r of payloads)if(!r.exception)r.rank=1+payloads.filter(x=>!x.exception&&x.percent>r.percent).length;
   if(session.testing){
    for(const p of payloads){const idx=trialMarks.findIndex(r=>r.id===p.id);if(idx>=0)trialMarks[idx]=p;else trialMarks.push(p)}
    session.cohorts=updatedCohorts;await refresh();status('Test marks saved in this tab only.');return;
   }
   if(payloads.length>450)throw Error('Use smaller batches (maximum 450 students).');
   for(let i=0;i<payloads.length;i+=450){
    const chunk=payloads.slice(i,i+450),last=i+450>=payloads.length;
    await runTransaction(db,async tx=>{
     const ref=sessionDoc(session.id),gate=await tx.get(ref);
     if(!gate.exists()||gate.data().updatedAt!==session.updatedAt||gate.data().status!=='draft')throw Error('Exam publishing started while saving class marks.');
     for(const p of chunk){const {id,...data}=p;tx.set(doc(db,'examResults',id),data)}
     if(last)tx.update(ref,{cohorts:updatedCohorts,updatedAt:now,history:changeLog(session,'Saved '+cohortLabel(cohort))});
    });
   }
   try{sessionStorage.removeItem(keyFor(session,cohort))}catch{}
   await refresh();
   status('✓ Saved '+payloads.length+' PRIVATE student results for '+cohortLabel(cohort)+'. No student or public website can see these drafts.');
  }catch(e){status('Class save failed: '+e.message,true)}
  finally{busy=false;panel.inert=false;renderSummary();$('courseExamSaveClass').disabled=session?.status!=='draft'}
 }
 async function publishAll(){
  if(busy||!session||session.testing||session.status==='published')return;
  busy=true;panel.inert=true;$('courseExamPublishAll').disabled=true;
  try{
   // A fresh server snapshot is mandatory; stale client previews are not release proof.
   if(session.status==='draft'&&session.cohorts.some(g=>sessionStorage.getItem(keyFor(session,g))))throw Error('Save or discard tab changes before publishing.');
   const liveSnap=await getDoc(sessionDoc(session.id));
   if(!liveSnap.exists())throw Error('Examination was deleted.');
   const current={id:session.id,...liveSnap.data()};
   if(current.updatedAt!==session.updatedAt)throw Error('Refresh and review updated marks first.');
   if(!['draft','publishing'].includes(current.status))throw Error('Examination is no longer available for publication.');
   if(current.status==='publishing'&&current.publisherUid!==auth.currentUser?.uid)
    throw Error('Another administrator is publishing this exam; do not start a second publish.');
   const snap=await getDocs(query(collection(db,'examResults'),where('sessionId','==',current.id)));
   const latest=snap.docs.map(d=>({id:d.id,...d.data()}));
   const readiness=checkRelease(current,latest);
   if(!readiness.ready)throw Error('Publish blocked: '+readiness.problems.slice(0,4).join(' | '));
   const releasable=latest.filter(r=>!r.exception);
   const confirmText='Publish '+readiness.total+' students ('+(latest.length-releasable.length)+' absent/withheld kept private) across '+current.cohorts.length+' class(es) for '+current.examTitle+'? Marks become visible ONLY after every class has published successfully. This action is not a draft.';
   if(!confirm(confirmText))return;
   const now=new Date().toISOString(),uid=auth.currentUser?.uid;
   if(!uid)throw Error('Administrator login expired.');
   await runTransaction(db,async tx=>{
    const ref=sessionDoc(current.id),state=await tx.get(ref);
    if(!state.exists())throw Error('Exam no longer exists.');
    const data=state.data();
    if(data.status==='published')throw Error('This exam was already published.');
    if(data.updatedAt!==current.updatedAt)throw Error('Class marks changed while reviewing publication. Refresh and verify again.');
    if(data.status==='publishing'&&data.publisherUid!==uid)throw Error('Another administrator is publishing this exam.');
    tx.update(ref,{status:'publishing',publisherUid:uid,publishStartedAt:now,updatedAt:now});
   });
   status('Checking secure student accounts and preparing publication indexes…');
   const roster=new Map(students.map(s=>[s.id,s]));
   let publishedCount=0;
   for(let offset=0;offset<releasable.length;offset+=55){
    const chunk=releasable.slice(offset,offset+55);
    const approvals=await Promise.all(chunk.map(p=>getDoc(doc(db,'studentAccess',p.studentId))));
    const hashes=await Promise.all(chunk.map(async p=>{
     const st=roster.get(p.studentId);
     return st?.dob&&st?.examid?examStudentLookupKey(st.examid,st.dob):null;
    }));
    const batch=writeBatch(db);
    for(let i=0;i<chunk.length;i++){
     const p=chunk[i];
     batch.set(doc(db,'examResults',p.id),{published:true,updatedAt:now},{merge:true});
     if(approvals[i].exists())batch.set(doc(db,'studentAccess',p.studentId),
      {resultIds:arrayUnion(p.id),updatedAt:now},{merge:true});
     if(hashes[i])batch.set(doc(db,'examResultLookups',hashes[i]),
      {enabled:true,resultIds:arrayUnion(p.id),updatedAt:now},{merge:true});
    }
    await batch.commit();publishedCount+=chunk.length;
    status('Preparing publication: '+publishedCount+'/'+releasable.length+' results. Still hidden from the public until final approval.');
   }
   // Recheck that every student document was written before the release switch.
   const confirmSnap=await getDocs(query(collection(db,'examResults'),where('sessionId','==',current.id)));
   const confirmed=confirmSnap.docs.map(d=>({id:d.id,...d.data()}));
   const check=checkRelease(current,confirmed);
   if(!check.ready||confirmed.some(r=>!r.exception&&r.published!==true))
    throw Error('The exam is incomplete after writing. Publication stays locked; use Resume Publishing.');
   const publicData={visible:$('courseExamAnnounce').checked===true,
    examTitle:current.examTitle,examDate:current.examDate,academicYear:current.academicYear,
    courseCount:current.cohorts.length,studentCount:check.total,publishedAt:now,sessionId:current.id};
   const finalBatch=writeBatch(db);
   finalBatch.set(sessionDoc(current.id),{status:'published',publishedAt:now,updatedAt:now,history:changeLog(current,'Published')},{merge:true});
   // No names, ALIA IDs, marks or photos are ever written to the public homepage.
   finalBatch.set(doc(db,'examAnnouncements','current'),publicData);
   await finalBatch.commit();
   let promotionCount=0,failures=0;
   if(current.finalForPromotion){
    for(const p of confirmed.filter(r=>!r.exception)){
     try{if((await maybePromoteStudent(db,p.studentId)).promoted)promotionCount++}
     catch(e){failures++;console.warn('Promotion follow-up needed:',p.studentId,e)}
    }
    if(promotionCount&&typeof onPromotion==='function')await Promise.resolve(onPromotion()).catch(console.warn);
   }
   await refresh();
   if(typeof onPublication==='function')await Promise.resolve(onPublication()).catch(console.warn);
   status('✅ SELECTED EXAM PUBLISHED! '+publishedCount+' student results are now available through approved Student Login and result links. Homepage notice '+(publicData.visible?'ON':'OFF')+'.'+(promotionCount?' Promotions: '+promotionCount+'.':'')+(failures?' Check '+failures+' promotion(s) manually.':''));
  }catch(e){
   status('Publication not completed: '+e.message+'. Drafts remain hidden until the exam is fully released. Refresh; use Resume Publishing if appropriate.',true);
  }finally{busy=false;panel.inert=false;renderSummary()}
 }
 $('courseExamSession').addEventListener('change',selectSession);
 $('courseExamClass').addEventListener('change',selectCohort);
 $('courseExamCreate').onclick=create;
 $('courseExamPrepare').onclick=()=>{
  try{parseExamSubjects(editor.value)}catch(e){status(e.message,true);return}
  showSubjects();renderClassRows(true);transfer();cache();
 };
 $('courseExamSaveClass').onclick=saveClass;
 $('courseExamPublishAll').onclick=publishAll;
 $('courseExamRefresh').onclick=async()=>{try{await refresh();status('✓ Examination and class results refreshed.')}catch(e){status(e.message,true)}};
 const now=new Date();
 $('courseExamDate').value=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
 $('courseExamYear').value=$('academicYearSelect')?.value||'2026–2027';
 return {load:refresh};
}
