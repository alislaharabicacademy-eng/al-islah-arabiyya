import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import { getFirestore, doc, collection, getDocFromServer as read, getDocs, query, where, setDoc, updateDoc, serverTimestamp, Timestamp, writeBatch } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const $ = id => document.getElementById(id);
const show = (id, visible) => { $(id).hidden = !visible; };
const notice = message => { $('notice').textContent = message; };
const app = initializeApp(await (await fetch('./firebase-config.json')).json());
const auth = getAuth(app), db = getFirestore(app);
const letters = 'ABCD';
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
const dayRef = day => doc(db,'quizDays',day);
const part = (day, key) => doc(dayRef(day),'parts',key);
const attempt = day => doc(dayRef(day),'attempts',auth.currentUser.email);
const profile = email => doc(db,'quizProfiles',email);
let person, timer, channelText;
const admin = new URLSearchParams(location.search).has('admin');
function handle(id, event, callback) {
  $(id).addEventListener(event, async e => {
    e.preventDefault();
    const control = e.submitter || e.currentTarget;
    control.disabled = true;
    try { await callback(); }
    catch (error) { notice('முடிக்க இயலவில்லை. மீண்டும் முயலவும். (' + (error.code || error.message) + ')'); }
    finally { control.disabled = false; }
  });
}
handle('login','click',()=>signInWithPopup(auth,new GoogleAuthProvider()));
handle('logout','click',async()=>{ await signOut(auth); location.reload(); });
for (const key of letters) {
  const label = document.createElement('label'), input = document.createElement('input');
  label.textContent = key; input.name = key; input.required = true;
  label.append(input); $('options').append(label);
}
$('reportDay').value = $('publish').elements.day.value = today();
const prevMonth = new Date(today().slice(0,7)+'-01T00:00:00Z');
prevMonth.setUTCDate(0);
$('month').max = $('month').value = prevMonth.toISOString().slice(0,7);
onAuthStateChanged(auth, async user => {
  show('login',!user); show('logout',!!user);
  if (!user) { notice('உங்கள் Google கணக்கில் உள்நுழையுங்கள்.'); return; }
  try {
    notice(user.email);
    if (admin) {
      await getDocs(collection(dayRef(today()),'attempts'));
      show('management',true); return;
    }
    const snap = await read(profile(user.email));
    if (!snap.exists()) {
      $('profile').elements.namedItem('name').value = user.displayName || '';
      show('registration',true); return;
    }
    person = snap.data(); await player();
  } catch (e) { notice('தகவலைத் திறக்க இயலவில்லை · '+e.code); }
});
handle('profile','submit',async()=>{
  const f = new FormData($('profile'));
  person = {name:f.get('name').trim(), age:Number(f.get('age')), town:f.get('town').trim(), shareName:f.has('shareName')};
  await setDoc(profile(auth.currentUser.email),person);
  show('registration',false); await player();
});
let playDay;
async function player() {
  playDay = today();
  $('greeting').textContent = 'அஸ்ஸலாமு அலைக்கும், '+person.name;
  show('play',true); show('monthly',true);
  const [day, entry] = await Promise.all([read(dayRef(playDay)),read(attempt(playDay))]);
  if (!day.exists()) { $('prompt').textContent = 'இன்றைய கேள்வி இன்னும் வெளியாகவில்லை.'; return; }
  if (entry.exists()) return renderAttempt(entry.data());
  $('prompt').textContent = 'கேள்விக்கு ஒரு முயற்சி. ஒரு விடையைத் தொட்டதும் பதிவாகும்.';
  show('start',true);
}
handle('start','click',async()=>{
  if (playDay !== today()) { location.reload(); return; }
  try { await setDoc(attempt(playDay),{started:serverTimestamp(),choice:-1}); }
  catch (e) { if (!(await read(attempt(playDay))).exists()) throw e; }
  show('start',false); await renderAttempt((await read(attempt(playDay))).data());
});
async function renderAttempt(entry) {
  clearInterval(timer);
  const question = (await read(part(playDay,'question'))).data();
  $('prompt').textContent = question.text; $('answers').replaceChildren();
  const buttons = question.options.map((option,i)=>{
    const button = document.createElement('button');
    button.textContent = letters[i]+'. '+option; $('answers').append(button);
    button.onclick = async()=>{
      clearInterval(timer); buttons.forEach(b=>b.disabled=true);
      try { await updateDoc(attempt(playDay),{choice:i}); await result(i); }
      catch (e) {
        notice('பதிவு நிலையைச் சரிபார்க்கவும். பக்கத்தை மீண்டும் திறந்தால் உங்கள் முயற்சி தொடரும்.');
        const saved = await read(attempt(playDay)); await renderAttempt(saved.data());
      }
    }; return button;
  });
  async function result(choice) {
    buttons.forEach(b=>b.disabled=true);
    const key = (await read(part(playDay,'answer'))).data().key;
    buttons[key].className='right'; buttons[key].textContent+=' ✓ சரியான விடை';
    if (choice>=0 && choice!==key) { buttons[choice].className='wrong'; buttons[choice].textContent+=' ✗ உங்கள் விடை'; }
    $('clock').textContent = choice<0?'நேரம் முடிந்தது':choice===key?'✓ உங்கள் பதில் சரி!':'✗ உங்கள் பதில் தவறு';
  }
  if (entry.choice>=0) return result(entry.choice);
  const deadline = Math.min(entry.started.toMillis()+15000,Date.parse(playDay+'T00:00:00+05:30')+86400000);
  function tick() {
    const seconds = Math.max(0,Math.ceil((deadline-Date.now())/1000));
    $('clock').textContent = '⏱ '+seconds+' விநாடிகள்';
    if (!seconds) {
      clearInterval(timer);
      read(attempt(playDay)).then(s=>result(s.data().choice)).catch(()=>notice('முடிவைப் பார்க்க பக்கத்தை மீண்டும் திறக்கவும்.'));
    }
  }
  timer=setInterval(tick,150); tick();
}
handle('publish','submit',async()=>{
  const f=new FormData($('publish')), day=f.get('day'), start=Date.parse(day+'T00:00:00+05:30');
  if(day<today()) throw Error('கடந்த தேதி');
  const text=f.get('question').trim(), options=Array.from(letters,k=>f.get(k).trim());
  if(!text || options.includes('') || new Set(options).size!==4) throw Error('நான்கு தனித்தனி விடைகளை உள்ளிடவும்');
  const batch=writeBatch(db);
  batch.set(dayRef(day),{opens:Timestamp.fromMillis(start),closes:Timestamp.fromMillis(start+86400000)});
  batch.set(part(day,'question'),{text,options});
  batch.set(part(day,'answer'),{key:letters.indexOf(f.get('key'))});
  await batch.commit(); notice(day+' · க்விஸ் சேமிக்கப்பட்டது.');
});
handle('report','click',async()=>{
  show('copy',false); $('results').replaceChildren(); $('totals').textContent='';
  const day=$('reportDay').value;
  const [keyDoc,qDoc,entries]=await Promise.all([read(part(day,'answer')),read(part(day,'question')),getDocs(collection(dayRef(day),'attempts'))]);
  if(!keyDoc.exists()) {notice('இந்தத் தேதியில் கேள்வி இல்லை.');return;}
  const key=keyDoc.data().key, q=qDoc.data(), winners=[];
  let correct=0;
  const rows=await Promise.all(entries.docs.map(async entry=>{
    const p=(await read(profile(entry.id))).data(), idx=entry.data().choice;
    return {p,email:entry.id,idx};
  }));
  rows.sort((a,b)=>Number(b.idx===key)-Number(a.idx===key));
  for(const {p,email,idx} of rows) {
    if(idx===key) { correct++; if(p.shareName) winners.push(p.name); }
    const li=document.createElement('li');
    li.textContent=[idx===key?'✓ சரி':idx<0?'பதில் இல்லை':'✗ தவறு',p.name,email,p.age,p.town,q.options[idx]].filter(Boolean).join(' · ');
    if(day.slice(0,7)<today().slice(0,7)) {
      const card=document.createElement('button'); card.textContent='மாதாந்திர PNG';
      card.onclick=async()=>{ card.disabled=true; try { await monthlyCard(day.slice(0,7),email,p.name); }
        catch(e){notice(e.message);} finally{card.disabled=false;} };
      li.append(' ',card);
    }
    $('results').append(li);
  }
  $('totals').textContent='பங்கேற்பு '+rows.length+' · சரியான பதில்கள் '+correct;
  channelText=['Al Islah Arabic Academy',day,q.text,'சரியான விடை — '+q.options[key],'சரியாகப் பதிலளித்தவர்கள்: '+correct,...winners].join('\n');
  show('copy',day<today()); notice('முடிவுகள் · '+day);
});
handle('copy','click',async()=>{await navigator.clipboard.writeText(channelText);notice('சேனலில் பகிர முடிவு நகலெடுக்கப்பட்டது.');});
handle('download','click',()=>monthlyCard($('month').value,auth.currentUser.email,person.name));
async function monthlyCard(month,email,name) {
  if(!month || month>=today().slice(0,7)) throw Error('நிறைவடைந்த மாதத்தைத் தேர்வு செய்யவும்');
  const start=Date.parse(month+'-01T00:00:00+05:30');
  const next=new Date(month+'-01T00:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);
  const end=Date.parse(next.toISOString().slice(0,10)+'T00:00:00+05:30');
  const days=await getDocs(query(collection(db,'quizDays'),where('opens','>=',Timestamp.fromMillis(start)),where('opens','<',Timestamp.fromMillis(end))));
  const scores=await Promise.all(days.docs.map(async d=>{
    const a=await read(doc(dayRef(d.id),'attempts',email));
    if(!a.exists()) return null;
    return Number(a.data().choice===(await read(part(d.id,'answer'))).data().key);
  }));
  const played=scores.filter(s=>s!==null);
  if(!played.length) {notice('அந்த மாதத்தில் உங்கள் பங்கேற்பு இல்லை.');return;}
  await statusCard(name,month,played.reduce((a,b)=>a+b,0),days.size,played.length);
}
async function statusCard(name,month,score,total,played) {
  const canvas=document.createElement('canvas'); canvas.width=1080;canvas.height=1920;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#0b362e';ctx.fillRect(0,0,1080,1920);
  for(const inset of [48,61]) {ctx.strokeStyle='#cfb476';ctx.lineWidth=2;ctx.strokeRect(inset,inset,1080-inset*2,1920-inset*2);}
  const logo=new Image();logo.src='./logo.png';await logo.decode();
  const scale=190/Math.max(logo.width,logo.height);
  ctx.drawImage(logo,540-logo.width*scale/2,235,logo.width*scale,logo.height*scale);
  function line(value,y,size,color,font='serif') {
    ctx.fillStyle=color;ctx.textAlign='center';ctx.font='600 '+size+'px '+font;ctx.fillText(value,540,y,900);
  }
  line('Al Islah Arabic Academy',525,62,'#f2dc9d');
  line('தினசரி க்விஸ்',715,54,'#fffcf2');
  line(new Intl.DateTimeFormat('ta-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00Z')),808,42,'#e5cf96');
  line(name,1020,88,'#fffaf0');
  line('சரியான பதில்கள்',1200,46,'#f2dc9d');
  line(String(score),1370,148,'#ffffff');
  line('பங்கேற்ற நாட்கள்  '+played+' / '+total,1530,45,'#fffaf0');
  line('மாஷா அல்லாஹ்!',1680,48,'#e5cf96');
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  const url=URL.createObjectURL(blob), link=document.createElement('a');
  link.href=url;link.download='Al-Islah-Quiz-'+month+'.png';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);notice('ஸ்டேட்டஸ் படம் தயாராகிவிட்டது.');
}
