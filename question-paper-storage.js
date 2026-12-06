import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {getFirestore,collection,query,where,getDocs,doc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const teacher=new URLSearchParams(location.search).get('teacher');
const saved=get('saved'),save=get('save'),copy=get('copy'),status=get('feedback');
const records=new Map();
let current='',owner='',revision=0;
const enable=flag=>{saved.disabled=save.disabled=copy.disabled=!flag};
enable(false);
function selectPaper(id){
 current=id;
 const data=records.get(id);
 owner=data?.owner||teacher||'admin';
 revision=data?.revision||0;
 restore(data?.fields||initial);
 saved.value=id;
}
function populate(){
 saved.replaceChildren(new Option('New Paper',''));
 for(const [id,data] of records)saved.add(new Option([data.fields.subject,data.fields.course,data.fields.date].join(' · '),id));
 saved.value=current;
}
try{
 const config=await fetch('firebase-config.json').then(r=>r.json());
 const app=initializeApp(config),db=getFirestore(app),auth=getAuth(app);
 const papers=collection(db,'questionPapers');
 onAuthStateChanged(auth,async user=>{
  enable(false);records.clear();current='';populate();selectPaper('');
  if(!user){status.textContent='Sign in through the teacher or admin dashboard to save drafts.';return}
  try{
   const snapshot=await getDocs(teacher?query(papers,where('owner','==',teacher)):papers);
   if(auth.currentUser?.uid!==user.uid)return;
   snapshot.forEach(item=>records.set(item.id,item.data()));populate();enable(true);
  }catch{status.textContent='Access to drafts is unavailable. Check your academy login.'}
 });
 saved.onchange=()=>{selectPaper(saved.value);status.textContent=''};
 copy.onclick=()=>{current='';revision=0;owner=teacher||'admin';saved.value='';status.textContent='Copy ready. Save it as a new draft.'};
 save.onclick=async()=>{
  const fields=capture();if(!fields.papertext.trim()||!fields.subject.trim())return alert('Enter a subject and questions.');
  const ref=current?doc(papers,current):doc(papers);
  enable(false);
  try{
   const entry={fields,owner,revision:revision+1,updatedAt:serverTimestamp()};
   await runTransaction(db,async tx=>{
    if(current){const snapshot=await tx.get(ref);if(snapshot.data()?.revision!==revision)throw Error('conflict')}
    tx.set(ref,entry);
   });
   records.set(ref.id,entry);current=ref.id;revision=entry.revision;populate();status.textContent='Draft saved.';
  }catch(e){status.textContent=e.message==='conflict'?'This draft has changed. Save a copy.':'Unable to save. Check your connection and permissions.'}
  finally{enable(!!auth.currentUser)}
 };
}catch{status.textContent='The draft service is unavailable.'}
