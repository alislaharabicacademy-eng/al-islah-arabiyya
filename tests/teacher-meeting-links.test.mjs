import test from 'node:test';
import assert from 'node:assert/strict';
import{readFileSync}from'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const src=read('teacher-meeting-links.js'),ctx={};
vm.runInNewContext(src.replace(/^import[^\n]*\n/gm,'').replace(/export function/g,'function')+'\nthis.api={meetingTargets,meetingAssignmentOptions,subjectMeetingFor};',ctx);
const normal=v=>JSON.parse(JSON.stringify(v));
test('Teacher uses existing assignment indexes and deduplicates student roster safely',()=>{
 const a={course:'muallama',batch:'',subject:'Fiqh',students:[{id:'s1'},{id:'s1'},{id:'s2'},{}]};
 assert.deepEqual(normal(ctx.api.meetingTargets(a)),[{id:'s1',studentIndex:0},{id:'s2',studentIndex:2}]);
 assert.deepEqual(normal(ctx.api.meetingAssignmentOptions([{},a,{course:'maktab',batch:'',subject:'Quran'}]).map(x=>x.index)),[1]);
});
test('Save updates a stable teacher link, distributes privately and prefills class timing',()=>{
 assert.match(src,/existing=a=>saved\.find/);assert.match(src,/previous\?doc\(db,'teacherMeetingLinks'/);
 assert.match(src,/prior\?\.timing\|\|current\?\.a\.timing/);
 assert.match(src,/batch\.set\(doc\(db,'teacherMeetingInbox',sid,'items'/);
 assert.match(src,/targets\.length\+removed\.length>499/);
 assert.match(src,/where\('courseId','==',course\),where\('batch','in'/);
 assert.match(read('teacher-login.html'),/meetingLinks\.setAssignments\(roster\.assignments\)/);
 assert.match(read('student-login.html'),/mountStudentMeetingLinks\(\{db,id:accessDoc\.id,access/);
});

test('Subject cards match exact teacher identity and legacy unique subject safely',()=>{
 const a={subject:'Fiqh',teacherId:'teacher1'},b={subject:'Fiqh',teacherId:'teacher2'},legacy={subject:'Fiqh'};
 const links=[{subject:'Fiqh',teacherId:'teacher1',url:'https://meet.google.com/a'},{subject:'Fiqh',teacherId:'teacher2',url:'https://meet.google.com/b'}];
 assert.equal(ctx.api.subjectMeetingFor(a,[a,b],links).url,links[0].url);
 assert.equal(ctx.api.subjectMeetingFor(b,[a,b],links).url,links[1].url);
 assert.equal(ctx.api.subjectMeetingFor(legacy,[legacy],links),null);
 assert.equal(ctx.api.subjectMeetingFor(legacy,[legacy],links.slice(0,1)).url,links[0].url);
 assert.equal(ctx.api.subjectMeetingFor(legacy,[legacy,b],links.slice(0,1)),null);
 assert.equal(ctx.api.subjectMeetingFor(a,[a],links.slice(1)),null);
 assert.match(read('student-login.html'),/slots:meetingSlots/);
 assert.match(read('admin-student-preview.js'),/slots:view.meetingSlots/);
 assert.match(src,/action.disabled=true/);
});
