import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pronunciationGroupKey,verifiedArabicEnrollment} from '../academy-course-catalog-core.js';
import {matchingStudentForRequest,requestReviewBucket} from '../existing-student-review-utils.js';

class FakeNode{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.style={};this.textContent='';this.className='';this.disabled=false;this.open=false;}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children;this.textContent=''}
}
const visibleText=node=>[node.textContent,...node.children.flatMap(child=>
 typeof child==='string'?[child]:[visibleText(child)])].join(' ');
function findNodes(node,predicate){
 const all=[];
 if(predicate(node))all.push(node);
 for(const child of node.children)if(child instanceof FakeNode)all.push(...findNodes(child,predicate));
 return all;
}
function mockFirestore(){
 const table={
  existingStudentRequests:[
   {id:'1'.repeat(32),name:'Maryam',dob:'2010-10-10',course:'muallama',status:'Pending Review',submittedAt:5},
   {id:'2'.repeat(32),name:'Aisha',dob:'2011-01-01',course:'muballigha',status:'Pending Review',submittedAt:4},
   {id:'3'.repeat(32),name:'Fatima',dob:'2012-02-02',course:'alima',status:'Approved',studentCode:'ALIA00007',submittedAt:3},
   {id:'4'.repeat(32),name:'Linked',dob:'2013-03-03',course:'muallama',status:'Pending Review',submittedAt:2},
   {id:'5'.repeat(32),name:'Archived',dob:'2014-04-04',course:'maktab',status:'Rejected',submittedAt:1}
  ],
  students:[
   {id:'student-a',name:'Aisha',dob:'2011-01-01',course:'muballigha',studentCode:'ALIA00005'},
   {id:'student-b',name:'Linked',dob:'2013-03-03',course:'muallama',studentCode:'ALIA00006',existingStudentRequestId:'4'.repeat(32)}
  ],
  courses:[
   {id:'muallama',name:'Muallama'},
   {id:'muballigha',name:'Muballigha'},
   {id:'alima',name:'Aalima'},
   {id:'maktab',name:'Maktab'}
  ],
  existingStudentIntakeLinks:[]
 };
 const updates=[],reads=[];
 function snapshot(collectionName,item){
  const id=item.id;
  return {id,ref:{collection:collectionName,id},data(){
   const data={...item};delete data.id;
   if(typeof data.submittedAt==='number'){
    const millis=data.submittedAt;
    data.submittedAt={toMillis:()=>millis,toDate:()=>new Date(millis*1000)};
   }
   return data;
  },exists(){return true}};
 }
 const api={
  table,updates,reads,
  collection(_db,name){return {collection:name}},
  doc(_db,name,id){return {collection:name,id}},
  async getDocs(ref){reads.push(ref.collection);return {docs:table[ref.collection].map(item=>snapshot(ref.collection,item))}},
  async getDoc(ref){const item=table[ref.collection].find(row=>row.id===ref.id);
   return item?snapshot(ref.collection,item):{exists:()=>false};},
  async updateDoc(ref,patch){const item=table[ref.collection].find(row=>row.id===ref.id);
   if(!item)throw Error('missing request');
   Object.assign(item,patch);updates.push({ref,patch});},
  async runTransaction(_db,work){const writes=[];await work({get:api.getDoc,update:(ref,patch)=>writes.push({ref,patch})});for(const {ref,patch} of writes)await api.updateDoc(ref,patch);},
  isProfilePhoto(){return false},
  academyCourseLabel(x){return String(x||'')},
  matchingStudentForRequest,requestReviewBucket,pronunciationGroupKey,verifiedArabicEnrollment,
  isVerifiedAcademyAdmin(){return true},
  serverTimestamp(){return 'now'},
  Timestamp:{fromDate(x){return {toMillis:()=>x.getTime()}}},
  writeBatch(){throw Error('not expected')},
  setDoc(){throw Error('not expected')}
 };
 return api;
}
async function loadModule(stubs){
 const source=readFileSync(new URL('../existing-student-intake-admin.js',import.meta.url),'utf8')
  .replace(/^import .*?;\s*$/gm,'');
 globalThis.__studentReviewTestStubs=stubs;
 const prefix='const {collection,doc,getDoc,getDocs,query,limit,setDoc,updateDoc,serverTimestamp,Timestamp,writeBatch,runTransaction,isProfilePhoto,academyCourseLabel,pronunciationGroupKey,verifiedArabicEnrollment,matchingStudentForRequest,requestReviewBucket,isVerifiedAcademyAdmin}=globalThis.__studentReviewTestStubs;\n';
 const encoded=Buffer.from(prefix+source,'utf8').toString('base64');
 return import('data:text/javascript;base64,'+encoded+'#test-'+(globalThis.__reviewImportCount=(globalThis.__reviewImportCount||0)+1));
}
function renderUI(){
 const els=new Map();
 const ids=['existingIntakeAdminStatus','existingIntakeCreateLink','existingIntakeCopyLink',
  'existingIntakeCloseLink','existingIntakeRefresh'];
 for(const prefix of ['existingIntakePending','existingIntakeApproved','existingIntakeClosed'])
  for(const suffix of ['Count','Courses','Detail','Title','Students','Back','Refresh'])
   ids.push(prefix+suffix);
 for(const id of ids)els.set(id,new FakeNode());
 globalThis.document={getElementById:id=>els.get(id),createElement:tag=>new FakeNode(tag),
  createTextNode:content=>String(content)};
 globalThis.confirm=()=>true;
 return els;
}
test('dedicated Pending and Approved pages start with ALL course tiles and show students only on course click',async()=>{
 const firestore=mockFirestore(),ui=renderUI();
 const {initExistingStudentIntakeAdmin}=await loadModule(firestore);
 const selected=[];
 const component=initExistingStudentIntakeAdmin({db:{},auth:{currentUser:{uid:'verified-admin',email:'admin@example.com',emailVerified:true}},
  onReview:(id,data)=>selected.push({id,data})});
 await component.refresh();
 const pendingGrid=ui.get('existingIntakePendingCourses');
 const approvedGrid=ui.get('existingIntakeApprovedCourses');
 const archivedGrid=ui.get('existingIntakeClosedCourses');
 assert.equal(findNodes(pendingGrid,n=>n.tagName==='BUTTON').length,4,'all four courses are shown, including zero-form courses');
 assert.equal(findNodes(approvedGrid,n=>n.tagName==='BUTTON').length,4);
 assert.equal(findNodes(archivedGrid,n=>n.tagName==='BUTTON').length,4);
 assert.match(ui.get('existingIntakePendingCount').textContent,/2 pending/);
 assert.match(ui.get('existingIntakeApprovedCount').textContent,/2 approved/);
 assert.match(ui.get('existingIntakeClosedCount').textContent,/1 closed/);
 assert.equal(ui.get('existingIntakePendingDetail').hidden,true,'pending page opens on the All Courses grid');
 assert.equal(ui.get('existingIntakeApprovedDetail').hidden,true);
 assert.equal(findNodes(pendingGrid,n=>n.className==='intake-form-row').length,0,'no student forms listed on the All Courses screen');
 assert.equal(firestore.table.existingStudentRequests.find(row=>row.id==='4'.repeat(32)).status,'Approved');
 assert.equal(firestore.table.existingStudentRequests.find(row=>row.id==='4'.repeat(32)).studentCode,'ALIA00006');
 assert.equal(firestore.table.students.length,2);
 const pendingMuallama=findNodes(pendingGrid,n=>n.tagName==='BUTTON'&&visibleText(n).includes('Muallama'))[0];
 assert.ok(pendingMuallama);
 pendingMuallama.onclick();
 assert.equal(ui.get('existingIntakePendingDetail').hidden,false);
 assert.equal(ui.get('existingIntakePendingCourses').hidden,true);
 assert.match(ui.get('existingIntakePendingTitle').textContent,/Muallama.*1 pending/);
 assert.match(visibleText(ui.get('existingIntakePendingStudents')),/Maryam/);
 assert.doesNotMatch(visibleText(ui.get('existingIntakePendingStudents')),/Fatima|Aisha|Linked/);
 const review=findNodes(ui.get('existingIntakePendingStudents'),n=>n.tagName==='BUTTON'&&n.textContent.includes('Review & Register'));
 assert.equal(review.length,1);
 review[0].onclick();
 assert.equal(selected.length,1);
 assert.equal(selected[0].data.name,'Maryam');
 ui.get('existingIntakePendingBack').onclick();
 assert.equal(ui.get('existingIntakePendingDetail').hidden,true);
 assert.equal(ui.get('existingIntakePendingCourses').hidden,false);
 const approvedMuallama=findNodes(approvedGrid,n=>n.tagName==='BUTTON'&&visibleText(n).includes('Muallama'))[0];
 approvedMuallama.onclick();
 assert.match(visibleText(ui.get('existingIntakeApprovedStudents')),/Linked/);
 assert.match(visibleText(ui.get('existingIntakeApprovedStudents')),/ALIA00006/);
 assert.doesNotMatch(visibleText(ui.get('existingIntakeApprovedStudents')),/Maryam|Aisha/);
 assert.equal(findNodes(ui.get('existingIntakeApprovedStudents'),n=>n.tagName==='BUTTON'&&n.textContent.includes('Register')).length,0);
 await component.openPage('studentApproved');
 assert.equal(ui.get('existingIntakeApprovedDetail').hidden,true,'returning to Approved Forms starts at All Courses');
 assert.equal(ui.get('existingIntakeApprovedCourses').hidden,false);
});
test('pending duplicate is manually closed and then appears only in Closed Forms, without issuing new ID',async()=>{
 const firestore=mockFirestore(),ui=renderUI();
 const {initExistingStudentIntakeAdmin}=await loadModule(firestore);
 const component=initExistingStudentIntakeAdmin({db:{},auth:{currentUser:{uid:'verified-admin',email:'admin@example.com',emailVerified:true}},
  onReview:()=>{}});
 await component.refresh();
 const pendingGrid=ui.get('existingIntakePendingCourses');
 const muballigha=findNodes(pendingGrid,n=>n.tagName==='BUTTON'&&visibleText(n).includes('Muballigha'))[0];
 muballigha.onclick();
 const pendingDetails=ui.get('existingIntakePendingStudents');
 assert.match(visibleText(pendingDetails),/Aisha/);
 assert.match(visibleText(pendingDetails),/DUPLICATE CHECK/);
 const closeButton=findNodes(pendingDetails,n=>n.tagName==='BUTTON'&&n.textContent.includes('Already Registered'));
 assert.equal(closeButton.length,1);
 await closeButton[0].onclick();
 const archived=firestore.table.existingStudentRequests.find(row=>row.id==='2'.repeat(32));
 assert.equal(archived.status,'Duplicate',ui.get('existingIntakeAdminStatus').textContent);
 assert.equal(archived.studentId,'student-a');
 assert.equal(archived.studentCode,'ALIA00005');
 assert.equal(firestore.table.students.length,2,'closing duplicate never creates a student');
 assert.match(ui.get('existingIntakePendingCount').textContent,/1 pending/);
 assert.match(ui.get('existingIntakeClosedCount').textContent,/2 closed/);
 const closedMuballigha=findNodes(ui.get('existingIntakeClosedCourses'),n=>n.tagName==='BUTTON'&&visibleText(n).includes('Muballigha'))[0];
 closedMuballigha.onclick();
 assert.match(visibleText(ui.get('existingIntakeClosedStudents')),/Aisha/);
 assert.match(visibleText(ui.get('existingIntakeClosedStudents')),/ALIA00005/);
 const approvedMuballigha=findNodes(ui.get('existingIntakeApprovedCourses'),n=>n.tagName==='BUTTON'&&visibleText(n).includes('Muballigha'))[0];
 approvedMuballigha.onclick();
 assert.doesNotMatch(visibleText(ui.get('existingIntakeApprovedStudents')),/Aisha/);
});

test('Arabic Pronunciation historical approved forms render under one tile',async()=>{
 const firestore=mockFirestore(),ui=renderUI();
 firestore.table.courses.push({id:'arabic-pronunciation',name:'Arabic Pronunciation'},{id:'old-arabic',name:'Arabic pronunciation'});
 for(let i=0;i<6;i++)firestore.table.existingStudentRequests.push({id:'arabic-form-'+i,name:'Test Student '+i,course:i<2?'old-arabic':'arabic-pronunciation',status:'Approved',studentCode:'ALIA0010'+i,submittedAt:10+i});
 const {initExistingStudentIntakeAdmin}=await loadModule(firestore);
 const component=initExistingStudentIntakeAdmin({db:{},auth:{currentUser:{uid:'verified-admin',email:'admin@example.com',emailVerified:true}},onReview:()=>{}});
 await component.refresh();
 const grid=ui.get('existingIntakeApprovedCourses');
 const tiles=findNodes(grid,n=>n.tagName==='BUTTON'&&visibleText(n).includes('Arabic Pronunciation'));
 assert.equal(tiles.length,1);
 assert.match(visibleText(tiles[0]),/6 approved forms/);
 tiles[0].onclick();
 for(let i=0;i<6;i++)assert.match(visibleText(ui.get('existingIntakeApprovedStudents')),new RegExp('Test Student '+i));
 assert.equal(firestore.table.existingStudentRequests.filter(x=>x.course==='old-arabic').length,2);
});

test('approved form totals are not mistaken for active official student totals',async()=>{
 const firestore=mockFirestore(),ui=renderUI();
 firestore.table.courses.push({id:'arabic-pronunciation',name:'Arabic Pronunciation'},{id:'old-arabic',name:'Arabic pronunciation'});
 for(let i=0;i<6;i++){
  const course=i<2?'arabic-pronunciation':'old-arabic';
  firestore.table.existingStudentRequests.push({id:'audit-form-'+i,name:'Audit Student '+i,course,status:'Approved',studentCode:'ALIA0020'+i,studentId:'audit-student-'+i,submittedAt:10+i});
  if(i<2)firestore.table.students.push({id:'audit-student-'+i,name:'Audit Student '+i,course,studentCode:'ALIA0020'+i,state:'Active'});
 }
 const {initExistingStudentIntakeAdmin}=await loadModule(firestore);
 const component=initExistingStudentIntakeAdmin({db:{},auth:{currentUser:{uid:'verified-admin',email:'admin@example.com',emailVerified:true}},onReview:()=>{}});
 await component.refresh();
 const tile=findNodes(ui.get('existingIntakeApprovedCourses'),n=>n.tagName==='BUTTON'&&visibleText(n).includes('Arabic Pronunciation'))[0];
 assert.match(visibleText(tile),/6 approved forms · 2 verified active linked students · 4 form\(s\) need review/);
 tile.onclick();
 assert.match(visibleText(ui.get('existingIntakeApprovedStudents')),/No verified official student record/);
 assert.equal(firestore.updates.filter(x=>x.ref.id.startsWith('audit-form-')).length,0);
});

test('approved form repair links the verified existing ID without changing the student record',async()=>{
 const firestore=mockFirestore(),ui=renderUI();
 firestore.table.courses.push({id:'arabic-pronunciation',name:'Arabic Pronunciation'},{id:'old-arabic',name:'Arabic pronunciation'});
 firestore.table.students.push({id:'pupil-1',name:'Test Pupil',dob:'2012-01-01',course:'arabic-pronunciation',studentCode:'ALIA00420',state:'Active',feeLedger:{paid:true}});
 firestore.table.existingStudentRequests.push({id:'form-pupil-1',name:'Test Pupil',dob:'2012-01-01',course:'old-arabic',studentCode:'ALIA00420',status:'Approved'});
 const {initExistingStudentIntakeAdmin}=await loadModule(firestore);
 const component=initExistingStudentIntakeAdmin({db:{},auth:{currentUser:{uid:'verified-admin',email:'admin@example.com',emailVerified:true}},onReview:()=>{}});
 await component.refresh();
 const tile=findNodes(ui.get('existingIntakeApprovedCourses'),n=>n.tagName==='BUTTON'&&visibleText(n).includes('Arabic Pronunciation'))[0];
 tile.onclick();
 const b=findNodes(ui.get('existingIntakeApprovedStudents'),n=>n.tagName==='BUTTON'&&visibleText(n).includes('Verify & Link Existing Student'))[0];
 assert.ok(b);await b.onclick();
 assert.equal(firestore.table.existingStudentRequests.find(x=>x.id==='form-pupil-1').studentId,'pupil-1');
 assert.deepEqual(firestore.table.students.find(x=>x.id==='pupil-1').feeLedger,{paid:true});
 assert.equal(firestore.updates.filter(x=>x.ref.collection==='students').length,0);
});

test('repair adds approved secondary Arabic enrollment once without replacing primary course or fees',async()=>{
 const firestore=mockFirestore(),ui=renderUI();
 firestore.table.courses.push({id:'arabic-pronunciation',name:'Arabic Pronunciation',published:false},{id:'arabic-pronounciation',name:'Arabic pronunciation',published:true});
 const code='ALIA00421',id='pupil-secondary',dob='2012-01-01';
 firestore.table.students.push({id,name:'Test Pupil',dob,course:'maktab',studentCode:code,state:'Active',feeLedger:{paid:true}});
 firestore.table.existingStudentRequests.push({id:'form-secondary',name:'Test Pupil',dob,course:'arabic-pronunciation',studentId:id,studentCode:code,status:'Approved',joiningDate:'2025-01-01',batch:''});
 const {initExistingStudentIntakeAdmin}=await loadModule(firestore);
 const component=initExistingStudentIntakeAdmin({db:{},auth:{currentUser:{uid:'verified-admin',email:'admin@example.com',emailVerified:true}},onReview:()=>{}});
 await component.refresh();
 const tile=findNodes(ui.get('existingIntakeApprovedCourses'),n=>n.tagName==='BUTTON'&&visibleText(n).includes('Arabic Pronunciation'))[0];tile.onclick();
 const click=async()=>{const b=findNodes(ui.get('existingIntakeApprovedStudents'),n=>n.tagName==='BUTTON'&&visibleText(n).includes('Repair & Sync Arabic Enrollments'))[0];assert.ok(b);await b.onclick()};
 await click();
 const student=firestore.table.students.find(x=>x.id===id);
 assert.equal(student.course,'maktab');assert.equal(student.studentCode,code);assert.deepEqual(student.feeLedger,{paid:true});
 assert.equal(student.additionalEnrollments.length,1);assert.equal(verifiedArabicEnrollment(student).course,'arabic-pronounciation');
 await click();assert.equal(student.additionalEnrollments.length,1);
});


test('Maktab legacy label verification only updates matching approved forms, never student records',async()=>{
 const firestore=mockFirestore(),ui=renderUI();
 firestore.table.courses.push({id:'childrens-quran-maktab',name:"Children's Quran Maktab"});
 for(const [i,batch] of [[1,'Batch 2'],[2,'Batch 3']]){
  const id='maktab-pupil-'+i,studentCode='ALIA0043'+i,name='Test Pupil '+i,dob='2012-01-01';
  firestore.table.students.push({id,studentCode,name,dob,course:'maktab',batch:'Batch 2',state:'Active',feeLedger:{paid:true}});
  firestore.table.existingStudentRequests.push({id:'maktab-form-'+i,studentId:id,studentCode,name,dob,course:'childrens-quran-maktab',batch,status:'Approved'});
 }
 const {initExistingStudentIntakeAdmin}=await loadModule(firestore);
 const component=initExistingStudentIntakeAdmin({db:{},auth:{currentUser:{uid:'verified-admin',emailVerified:true}},onReview:()=>{}});
 await component.refresh();
 const tile=findNodes(ui.get('existingIntakeApprovedCourses'),n=>n.tagName==='BUTTON'&&visibleText(n).includes("Children's Quran Maktab"))[0];tile.onclick();
 const verify=findNodes(ui.get('existingIntakeApprovedStudents'),n=>n.tagName==='BUTTON'&&visibleText(n).includes('Verify Matching Maktab Records'))[0];
 assert.ok(verify);await verify.onclick();
 assert.equal(firestore.table.existingStudentRequests.find(x=>x.id==='maktab-form-1').maktabLabelVerification.officialCourse,'maktab');
 assert.equal(firestore.table.existingStudentRequests.find(x=>x.id==='maktab-form-2').maktabLabelVerification,undefined);
 assert.equal(firestore.updates.filter(x=>x.ref.collection==='students').length,0);
});
