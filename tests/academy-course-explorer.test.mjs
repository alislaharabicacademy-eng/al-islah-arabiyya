import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const catalog=read('all-courses.html'),detail=read('courses.html'),css=read('academy-course-explorer.css'),js=read('academy-course-explorer.js');
test('Course explorer uses two columns on phones and links complete cards to their detail page',()=>{
 assert.match(css,/\.explorer-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(catalog,/details\.className='explorer-link'/);
 assert.match(catalog,/url\.searchParams\.set\('course',d\.id\)/);
 assert.match(catalog,/details\.append\(art,title,meta,desc,action\)/);
 assert.match(catalog,/where\('published','==',true\)/);
 assert.match(catalog,/d\.published===true&&d\.name/);
 assert.doesNotMatch(catalog,/apply\.href=/);
});
test('Course details preserve all dynamic data fields and continuation policy',()=>{
 for(const field of ['name','duration','description','eligibility','kitabs','yearlyCurriculum','sanadAward','syllabus','fees','timings','apply','alimaAdmissionNote'])assert.match(detail,new RegExp('id="'+field+'"'));
 assert.match(detail,/AcademyCoursePublicCopy\.enrich\(id,saved\)/);
 assert.match(detail,/saved\.published===true/);
 assert.match(detail,/document\.getElementById\('apply'\)\.hidden=id==='alima'/);
 assert.match(detail,/document\.getElementById\('alimaAdmissionNote'\)\.hidden=id!=='alima'/);
 assert.match(detail,/new URLSearchParams\(location\.search\)\.get\('app'\)==='1'/);
 assert.match(css,/#apply\[hidden\]\{display:none!important\}/);
});
test('Cinematic animation is progressive, scoped and respects reduced motion',()=>{
 assert.match(css,/@keyframes ceCardIn/);assert.match(css,/@keyframes ceDetailIn/);assert.match(css,/@keyframes ceBookFloat/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.doesNotMatch(js,/firebase|preventDefault|localStorage|sessionStorage/);
 const el={style:{setProperty(){}},classList:{add(){throw Error('Reduced motion should not animate')}}};
 vm.runInNewContext(js,{document:{querySelector:()=>({querySelectorAll:()=>[el]})},window:{IntersectionObserver:function(){},matchMedia:()=>({matches:true})}});
});
