import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const js=read('academy-learning.js'),admin=read('admin.html'),css=read('academy-learning-ui.css');
function node(tag){return {tag,children:[],dataset:{},append(...nodes){this.children.push(...nodes)},setAttribute(){}}}
const context={document:{createElement:node},URL};
vm.runInNewContext(js.replace(/^import[^\n]*\n/gm,'').replace(/export function/g,'function')+'\nthis.menu=learningModuleMenu;this.drive=driveFileId;',context);
test('Admin has exactly six independently clickable module cards',()=>{
 const picked=[],menu=context.menu({admin:true,onChoose:k=>picked.push(k)});
 assert.deepEqual(menu.children.map(x=>x.dataset.module),['library','quiz','live','progress','homework','backup']);
 for(const card of menu.children){assert.equal(card.type,'button');card.onclick()}
 assert.deepEqual(picked,['library','quiz','live','progress','homework','backup']);
 assert.equal(context.menu({onChoose(){}}).children.length,5);
 assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
test('Admin card screens filter activities and backup opens existing protected tool',()=>{
 assert.match(js,/create\.setMode\(k\)/);
 assert.match(js,/x\.status==='pending'&&x\.kind===mode/);
 assert.match(js,/h\.filter\(x=>x\.kind===mode\)/);
 assert.match(js,/backupPanel\.hidden=!backup/);
 assert.match(admin,/onBackup:\(\)=>\{switchTab\('teachers'\)/);
 assert.match(admin,/adminDataBackup/);
});
test('Drive direct download is only generated for valid Drive files',()=>{
 assert.equal(context.drive('https://drive.google.com/file/d/ABCdef_123456/view'),'ABCdef_123456');
 assert.equal(context.drive('https://drive.google.com/open?id=ABCdef_123456'),'ABCdef_123456');
 assert.equal(context.drive('https://drive.google.com/drive/folders/ABCdef_123456'),'');
 assert.equal(context.drive('https://drive.google.com.evil.test/file/d/ABCdef_123456/view'),'');
 assert.equal(context.drive('javascript:alert(1)'),'');
 assert.match(js,/Read online/);assert.match(js,/Download PDF/);
});
