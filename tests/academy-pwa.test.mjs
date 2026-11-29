import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const txt=p=>read(p).toString('utf8');
test('PWA manifest links original academy assets at exact installable icon dimensions',()=>{
 const m=JSON.parse(txt('academy.webmanifest'));
 assert.equal(m.display,'standalone');assert.equal(m.start_url,'/?app=1');assert.equal(m.scope,'/');
 for(const size of [192,512]){const icon=m.icons.find(i=>i.sizes===size+'x'+size);assert.ok(icon);const b=read(icon.src.slice(1));assert.equal(b.readUInt32BE(16),size);assert.equal(b.readUInt32BE(20),size);}
 const home=txt('index.html');for(const s of ['rel="manifest" href="/academy.webmanifest"','id="academy-install-button"','/academy-pwa.js','/academy-pwa.css','student-login.html','teacher-login.html','admin.html'])assert.ok(home.includes(s),s);
});
test('service worker never caches or intercepts private data requests and returns generic offline navigation',async()=>{
 const handlers={};let requests=0,offline=false;const origin='https://alislaharabicacademy.pages.dev';
 vm.runInNewContext(txt('academy-sw.js'),{self:{location:{origin},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{},clients:{claim:async()=>{}}},URL,Response,fetch:async(req,options)=>{requests++;assert.equal(options.cache,'no-store');if(offline)throw Error('offline');return new Response('network response')}});
 function send(url,method='GET',mode='navigate'){let response;handlers.fetch({request:{url,method,mode},respondWith:r=>response=r});return response}
 assert.equal(send(origin+'/student-login.html','POST'),undefined);
 assert.equal(send(origin+'/firebase-config.json','GET','cors'),undefined);
 assert.equal(send('https://firestore.googleapis.com/data'),undefined);
 assert.equal(requests,0);
 assert.equal(await(await send(origin+'/student-login.html')).text(),'network response');
 offline=true;const result=await send(origin+'/admin.html');assert.equal(result.status,503);assert.equal(result.headers.get('Cache-Control'),'no-store');assert.match(await result.text(),/You are offline/);assert.equal(requests,2);
});

test('APK entry opens separate app UI without changing normal public website route',()=>{
 const source=txt('academy-app-route.js');
 for(const [search,expected] of [['?app=1','/academy-app.html'],['',''],['?course=alima','']]){
 let target='';vm.runInNewContext(source,{URLSearchParams,location:{search,replace:v=>target=v}});assert.equal(target,expected);
 }
 const app=txt('academy-app.html');for(const tab of ['home','learning','notices','account']){assert.ok(app.includes('id="'+tab+'"'));assert.ok(app.includes('data-app-tab="'+tab+'"'));}
 for(const path of ['student-login','teacher-login','admin','all-courses','admission','exam-results'])assert.ok(app.includes('/'+path+'.html?app=1'));
 assert.ok(app.includes('name="robots" content="noindex,nofollow"'));assert.ok(!app.includes('firebase-auth'));
 for(const path of ['student-login.html','teacher-login.html','admin.html'])assert.ok(txt(path).includes('/academy-app-ui.js'));
});
