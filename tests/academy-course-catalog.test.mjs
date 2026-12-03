import test from 'node:test';
import assert from 'node:assert/strict';
import {
 academyCourseLabel,validAcademyCourseId,normaliseAcademyCourseList,pronunciationGroupKey,directoryCourseIdentity,courseBatchSettings,courseBatchOptions,validCourseBatch
} from '../academy-course-catalog-core.js';

test('Academy Admin and student forms share one clean course display name',()=>{
 assert.equal(academyCourseLabel('  Muballigha  — 2 Years '),'Muballigha');
 assert.equal(academyCourseLabel(' Tajweed  for   Girls '),'Tajweed for Girls');
 assert.equal(academyCourseLabel('Alima'),'Alima');
});
test('student class picker includes new published Academy courses, never hidden/config',()=>{
 const result=normaliseAcademyCourseList([
  {id:'muallama',data:{name:'Muallama',published:true}},
  {id:'tajweed-for-girls',data:{name:'Tajweed for Girls',published:true}},
  {id:'childrens-quran-maktab',data:{name:"Children's Quran Maktab",published:true}},
  {id:'alima',data:{name:'Alima',published:true}},
  {id:'hidden-course',data:{name:'Hidden Course',published:false}},
  {id:'admission-form-config',data:{name:'Admission Settings',published:true}},
  {id:'untitled',data:{published:true}},
  {id:'muallama',data:{name:'Duplicate Muallama',published:true}}
 ]);
 assert.deepEqual(result.map(x=>x.id),[
  'alima','childrens-quran-maktab','muallama','tajweed-for-girls'
 ]);
 assert.equal(result.find(x=>x.id==='tajweed-for-girls').name,'Tajweed for Girls');
 assert.ok(!result.some(x=>x.id==='hidden-course'));
});
test('course document identifiers remain canonical and cannot read arbitrary collections',()=>{
 assert.equal(validAcademyCourseId('tajweed-for-girls'),true);
 assert.equal(validAcademyCourseId('adminAccess/foo'),false);
 assert.equal(validAcademyCourseId('admission-form-config'),false);
 assert.equal(validAcademyCourseId('../students'),false);
 assert.equal(validAcademyCourseId(''),false);
});

test('Arabic Pronunciation aliases preserve six archived form references in one display group',()=>{
 const labels=new Map([['arabic-pronunciation','Arabic pronunciation'],['legacy-arabic','Arabic pronunciation']]);
 const forms=[...Array.from({length:2},(_,i)=>({id:'old'+i,course:'legacy-arabic'})),...Array.from({length:4},(_,i)=>({id:'new'+i,course:'arabic-pronunciation'}))];
 const groups=new Map();
 for(const form of forms){const key=pronunciationGroupKey(form.course,labels);groups.set(key,[...(groups.get(key)||[]),form.id]);}
 assert.equal(groups.size,1);assert.equal(groups.get('arabic-pronunciation').length,6);
 assert.equal(pronunciationGroupKey('Arabic Pronounciation'), 'arabic-pronunciation');
 assert.equal(pronunciationGroupKey('Arabic Grammar'), 'Arabic Grammar');
 assert.equal(forms[0].course,'legacy-arabic');
});
test('public Arabic Pronunciation picker retains one real published course ID',()=>{
 const data=normaliseAcademyCourseList([
 {id:'legacy-arabic',data:{name:'Arabic pronunciation',published:true}},
 {id:'arabic-pronunciation',data:{name:'Arabic Pronunciation',published:true}},
 {id:'arabic-grammar',data:{name:'Arabic Grammar',published:true}}
 ]);
 assert.deepEqual(data,[{id:'arabic-grammar',name:'Arabic Grammar'},{id:'arabic-pronunciation',name:'Arabic Pronunciation'}]);
 assert.deepEqual(normaliseAcademyCourseList([{id:'legacy-arabic',data:{name:'Arabic pronunciation',published:true}}]),[{id:'legacy-arabic',name:'Arabic Pronunciation'}]);
});

test('legacy Maktab keeps 30 batches, other courses can enable five',()=>{
 assert.deepEqual(courseBatchSettings('maktab'),{enabled:true,count:30});
 assert.deepEqual(courseBatchSettings('arabic-pronunciation'),{enabled:false,count:5});
 assert.deepEqual(courseBatchSettings('muallama',{batchEnabled:true}),{enabled:true,count:5});
 assert.deepEqual(courseBatchSettings('maktab',{batchEnabled:false,batchCount:37}),{enabled:false,count:37});
});
test('batch count can expand beyond 30 without code changes or renumbering',()=>{
 const settings={batchEnabled:true,batchCount:32};
 const options=courseBatchOptions('maktab',settings);
 assert.equal(options.length,32);
 assert.equal(options[29],'Batch 30');
 assert.equal(options[30],'Batch 31');
 assert.equal(validCourseBatch('maktab',settings,'Batch 32'),true);
 assert.equal(validCourseBatch('maktab',settings,'Batch 33'),false);
 assert.equal(validCourseBatch('muallama',{batchEnabled:false},''),true);
 assert.equal(validCourseBatch('muallama',{batchEnabled:false},'Batch 1'),false);
});

test('all course directories resolve only unique catalog names and preserve distinct IDs',()=>{
 const names=new Map([['arabic-pronunciation','Arabic Pronunciation'],['old-arabic','Arabic pronunciation'],['muallama','Muallama'],['custom-quran','Quran Reading'],['custom-quran-2','Quran Reading']]);
 assert.equal(directoryCourseIdentity('old-arabic',names),'arabic-pronunciation');
 assert.equal(directoryCourseIdentity('  MUALLAMA  ',names),'muallama');
 assert.equal(directoryCourseIdentity('custom-quran',names),'custom-quran');
 assert.equal(directoryCourseIdentity('Quran Reading',names),'Quran Reading');
 assert.equal(directoryCourseIdentity('Other Course',names),'Other Course');
});
