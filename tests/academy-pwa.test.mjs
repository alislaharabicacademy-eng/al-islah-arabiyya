import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const txt=p=>read(p).toString('utf8');
test('public site no longer advertises an installable app',()=>{
 const m=JSON.parse(txt('academy.webmanifest'));
 assert.equal(m.display,'browser');assert.equal(m.start_url,'/');assert.equal(m.id,'/');assert.equal(m.shortcuts,undefined);
 for(const size of [192,512]){const icon=m.icons.find(i=>i.sizes===size+'x'+size);const b=read(icon.src.slice(1));assert.equal(b.readUInt32BE(16),size);assert.equal(b.readUInt32BE(20),size);}
 const home=txt('index.html');
 for(const s of ['rel="manifest"','academy-install-panel','academy-install-button','academy-app-access','apple-mobile-web-app-capable','/academy-pwa.js'])assert.ok(!home.includes(s),s);
 for(const s of ['student-login.html','teacher-login.html','admin.html','academy3dScene'])assert.ok(home.includes(s),s);
});
test('retirement worker unregisters itself and never intercepts or caches requests',async()=>{
 const handlers={};let skip=0,removed=0;
 vm.runInNewContext(txt('academy-sw.js'),{self:{addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{skip++},registration:{unregister:async()=>{removed++}}}});
 let promise;handlers.install({waitUntil:p=>promise=p});await promise;assert.equal(skip,1);
 handlers.activate({waitUntil:p=>promise=p});await promise;assert.equal(removed,1);assert.equal(handlers.fetch,undefined);
});
test('legacy app links return to normal website mode, preserving other URL fields',async()=>{
 const origin='https://alislaharabicacademy.pages.dev';
 for(const file of ['academy-app-route.js','academy-app-ui.js']){
  for(const [path,expected] of [['/?app=1','/'],['/courses?app=1&course=alima#about','/courses?course=alima#about'],['/admin?course=alima',null]]){
   let target=null,removed=0,other=0,registered=0;
   vm.runInNewContext(txt(file),{URL,location:{href:origin+path,origin},history:{state:null,replaceState:(s,t,url)=>target=url},navigator:{serviceWorker:{register:()=>{registered++},getRegistrations:async()=>[{active:{scriptURL:origin+'/academy-sw.js'},unregister:async()=>{removed++}},{active:{scriptURL:origin+'/other.js'},unregister:async()=>{other++}}]}}});
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(target,expected);assert.equal(removed,1);assert.equal(other,0);assert.equal(registered,0);
  }
 }
 const app=txt('academy-app.html');assert.match(app,/http-equiv="refresh" content="0;url=\/"/);assert.ok(!app.includes('aa-splash'));assert.ok(!app.includes('rel="manifest"'));
});
