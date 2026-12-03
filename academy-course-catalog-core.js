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
// Directory only: preserve actual IDs and resolve historical display names
// only when the catalog gives a unique answer. Never guess between distinct courses.
export function directoryCourseIdentity(value,courseNames=new Map()){
 const raw=String(value||'unassigned').trim();
 const pronunciation=pronunciationGroupKey(raw,courseNames);
 if(pronunciation==='arabic-pronunciation')return pronunciation;
 if(courseNames.has(raw))return raw;
 const normal=v=>academyCourseLabel(v).toLowerCase().replace(/[^a-z0-9]/g,'');
 const match=normal(raw);
 if(!match)return raw;
 const candidates=[...courseNames].filter(([id,name])=>normal(id)===match||normal(name)===match);
 return candidates.length===1?candidates[0][0]:raw;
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

// Per-course batch settings. Legacy Maktab courses start at 30, others at 5.
// A disabled setting retains its count so re-enabling never renumbers batches.
export function courseBatchSettings(course,data={}){
 const legacy=['maktab','childrens-quran-maktab'].includes(String(course||''));
 const enabled=typeof data.batchEnabled==='boolean'?data.batchEnabled:legacy;
 const count=Number.isSafeInteger(data.batchCount)&&data.batchCount>=5?data.batchCount:legacy?30:5;
 return {enabled,count};
}
export function courseBatchOptions(course,data={}){
 const {count}=courseBatchSettings(course,data);
 return Array.from({length:count},(_,i)=>'Batch '+(i+1));
}
export function validCourseBatch(course,data,batch){
 const {enabled,count}=courseBatchSettings(course,data);
 if(!enabled)return !batch;
 const match=/^Batch ([1-9][0-9]*)$/.exec(String(batch||''));
 return !!match&&Number.isSafeInteger(Number(match[1]))&&Number(match[1])<=count;
}
