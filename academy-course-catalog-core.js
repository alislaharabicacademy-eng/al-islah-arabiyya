/* Canonical course naming shared by the Admin and student-facing forms.
 * No hardcoded extra courses are silently added to the public registry.
 */
export function academyCourseLabel(input){
 return String(input??'').replace(/[\u2018\u2019]/g,"'")
  .replace(/\s*[\u2013\u2014-]\s*\d+\s*years?\s*$/i,'')
  .replace(/\s+/g,' ').trim().slice(0,120);
}
// Match only Arabic Pronunciation, including historical spelling and separators.
export function isArabicPronunciationCourse(value){
 return /^arabicpron(?:un|oun)ciation(?:class|course)?$/.test(academyCourseLabel(value).toLowerCase().replace(/[^a-z]/g,''));
}
// Group historical IDs by their known catalog label without rewriting records.
export function pronunciationGroupKey(value,courseNames=new Map()){
 const raw=String(value||'unassigned');
 return isArabicPronunciationCourse(raw)||isArabicPronunciationCourse(courseNames.get(raw))
  ?'arabic-pronunciation':raw;
}
export function validAcademyCourseId(id){
 return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(id||'')) &&
  id!=='admission-form-config';
}
export function normaliseAcademyCourseList(rows){
 const used=new Set(),result=[];
 for(const row of rows||[]){
  const id=String(row.id||''),data=row.data||{};
  const name=academyCourseLabel(data.name);
  if(!validAcademyCourseId(id)||!name||data.published!==true||used.has(id))continue;
  used.add(id);result.push({id,name});
 }
 const matching=result.filter(row=>isArabicPronunciationCourse(row.id)||isArabicPronunciationCourse(row.name));
 // Keep the actual published document ID, never generate a replacement ID.
 if(matching.length){
  const preferred=matching.find(row=>row.id==='arabic-pronunciation')||matching.slice().sort((a,b)=>a.id.localeCompare(b.id))[0];
  const remaining=result.filter(row=>!matching.includes(row));
  remaining.push({id:preferred.id,name:'Arabic Pronunciation'});
  return remaining.sort((a,b)=>a.name.localeCompare(b.name,'en',{sensitivity:'base'}));
 }
 return result.sort((a,b)=>a.name.localeCompare(b.name,'en',{sensitivity:'base'}));
}


// Official secondary membership, created only after administrator verification.
// Pending course requests never affect class counts.
export function verifiedArabicEnrollment(student,courseNames=new Map()){
 if(!student||['inactive','completed','archived','rejected','withdrawn','deleted','suspended'].includes(String(student.state||'').toLowerCase())||student.recordStatus==='archived')return null;
 if(pronunciationGroupKey(student.course,courseNames)==='arabic-pronunciation')return null;
 return (Array.isArray(student.additionalEnrollments)?student.additionalEnrollments:[]).find(e=>e.state==='Active'&&e.source==='approved-existing-student-form'&&pronunciationGroupKey(e.course,courseNames)==='arabic-pronunciation')||null;
}


// Roster projections never change the stored student identity or enrollment.
export function activeTeachingEnrollments(student={}){
 if(student.recordStatus==='archived'||['inactive','archived','rejected','withdrawn','deleted','suspended','pending'].includes(String(student.state||'').toLowerCase()))return [];
 const list=[],seen=new Set();
 const add=e=>{
  if(!e?.course)return;
  const key=JSON.stringify([pronunciationGroupKey(e.course),String(e.batch||'').trim().toLowerCase()]);
  if(seen.has(key))return;
  seen.add(key);list.push({course:String(e.course),batch:String(e.batch||''),courseYear:Number(e.courseYear)||0});
 };
 if(String(student.state||'').toLowerCase()!=='completed')add(student);
 for(const e of Array.isArray(student.additionalEnrollments)?student.additionalEnrollments:[])if(e?.state==='Active')add(e);
 return list;
}
export function matchesTeachingAssignment(student,assignment,normalize=pronunciationGroupKey){
 if(!assignment?.course)return false;
 const course=normalize(assignment.course),batch=String(assignment.batch||'').trim().toLowerCase();
 if(['maktab','childrens-quran-maktab'].includes(course)&&!batch)return false;
 return activeTeachingEnrollments(student).some(e=>normalize(e.course)===course&&String(e.batch||'').trim().toLowerCase()===batch);
}
