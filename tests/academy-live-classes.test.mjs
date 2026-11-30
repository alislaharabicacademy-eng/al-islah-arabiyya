import test from 'node:test';
import assert from 'node:assert/strict';
import{readFileSync}from'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const js=read('academy-live-classes.js'),core=read('academy-course-catalog-core.js'),admin=read('admin.html'),student=read('student-login.html'),teacher=read('teacher-login.html');
const env={URL};vm.runInNewContext(core.replace(/export function/g,'function')+'\n'+js.replace(/^import[^\n]*\n/gm,'').replace(/export function/g,'function')+'\nthis.api={liveCourseList,liveRecipients,safeLiveMeetingLink};',env);
const normal=x=>JSON.parse(JSON.stringify(x));
test('New admin courses appear even without approved accounts; reserved config excluded',()=>{
 const courses=env.api.liveCourseList([{id:'new-course',name:'New Course',published:true},{id:'muallama',name:'Muallama',published:false},{id:'admission-form-config',name:'Settings'}]);
 assert.deepEqual(normal(courses.map(x=>x.id)),['muallama','new-course']);
 const r=env.api.liveRecipients({courseId:'new-course',courses,students:[{id:'s1',course:'new-course'},{id:'s2',course:'New Course',state:'Active'},{id:'s3',course:'new-course',state:'Inactive'},{id:'s4',course:'muallama'}],teachers:[{id:'t1',assignments:[{course:'new-course'},{course:'new-course'}]},{id:'t2',recordStatus:'archived',assignments:[{course:'new-course'}]},{id:'t3',assignments:[{course:'muallama'}]}],studentAccess:[],teacherAccess:[],courseKey:v=>v});
 assert.deepEqual(normal(r.students.map(x=>x.id)),['s1','s2']);assert.deepEqual(normal(r.teachers.map(x=>x.id)),['t1']);assert.equal(r.approvedStudents,0);
});
test('One publish batch sends both private recipient inboxes and supports withdrawal',()=>{
 assert.match(js,/batch\.set\(doc\(db,'liveClassStudentInbox',sid,'items',ref\.id\),v\)/);
 assert.match(js,/batch\.set\(doc\(db,'liveClassTeacherInbox',tid,'items',ref\.id\),v\)/);
 assert.match(js,/total>499/);assert.match(js,/await batch\.commit\(\)/);
 assert.match(js,/batch\.delete\(doc\(db,'liveClassStudentInbox'/);
 assert.match(student,/mountLiveClassInbox\(\{db,id:accessDoc\.id,kind:'student'/);assert.match(teacher,/mountLiveClassInbox\(\{db,id,kind:'teacher'/);
 assert.match(admin,/courseKey,onBackup/);assert.match(js,/onSnapshot\(q,/);
});
test('Only HTTPS meeting links are accepted',()=>{assert.ok(env.api.safeLiveMeetingLink('https://meet.google.com/test'));assert.equal(env.api.safeLiveMeetingLink('javascript:alert(1)'),'');assert.equal(env.api.safeLiveMeetingLink('https://user:pass@example.com'),'')});
