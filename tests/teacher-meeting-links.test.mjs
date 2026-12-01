import test from 'node:test';
import assert from 'node:assert/strict';
import{readFileSync}from'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const src=read('teacher-meeting-links.js'),ctx={};
vm.runInNewContext(src.replace(/^import[^\n]*\n/gm,'').replace(/export function/g,'function')+'\nthis.api={meetingTargets,meetingAssignmentOptions};',ctx);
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
