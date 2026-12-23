(() => {
'use strict';
const firebaseConfig = {
  apiKey: "AIzaSyCVgLwa8--Myp1YUPkeGUj_Ik6-r-Qe07U",
  authDomain: "starostat-5252.firebaseapp.com",
  projectId: "starostat-5252",
  storageBucket: "starostat-5252.firebasestorage.app",
  messagingSenderId: "605421010162",
  appId: "1:605421010162:web:d1dc108e7229f79207646b",
  measurementId: "G-33L53BFLNY"
};
// The Firebase web configuration identifies the already published project.
// Guest data never leaves this device unless explicitly imported.
const enc = new TextEncoder();
const random = size => crypto.getRandomValues(new Uint8Array(size));
function encode(bytes){
 let text='';
 for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(text);
}
const decode = value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
async function keyFor(password,salt){
 const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:decode(salt),iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(s,text){
 const iv=random(12);
 const raw=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(s.uid)},s.key,enc.encode(text));
 return {version:1,salt:s.salt,iv:encode(iv),payload:encode(new Uint8Array(raw)),revision:s.rev+1};
}
async function unseal(uid,key,box){
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(box.iv),additionalData:enc.encode(uid)},key,decode(box.payload));
 return JSON.parse(new TextDecoder().decode(raw));
}
const messages={
 'auth/invalid-email':'Проверьте адрес почты.',
 'auth/email-already-in-use':'Этот адрес уже зарегистрирован. Выберите вход.',
 'auth/weak-password':'Введите более длинный пароль.',
 'auth/too-many-requests':'Слишком много попыток. Попробуйте позже.',
 'auth/network-request-failed':'Нет связи с Firebase. Проверьте подключение.',
 'auth/operation-not-allowed':'В проекте Firebase отключён вход по почте.',
 'auth/user-disabled':'Аккаунт отключён.',
 'permission-denied':'Нет доступа к облачному журналу. Проверьте правила Firestore.',
 'unavailable':'Облако недоступно. Проверьте интернет и повторите.',
 'conflict':'Есть новая версия с другого устройства. Скачайте свою копию перед повторным входом.',
 'large':'Журнал слишком большой для облака. Скачайте резервную копию.',
 'unlock':'Пароль входа изменился. Для переноса укажите прежний пароль журнала.',
 'invalid':'Не удалось проверить журнал. Исходные данные сохранены.',
 'insecure':'Для аккаунтов откройте сайт через HTTPS или localhost.'
};
const fail=code=>Object.assign(new Error(code),{code});
const message=e=>messages[e.code]||(['auth/wrong-password','auth/invalid-credential','auth/invalid-login-credentials','auth/user-not-found'].includes(e.code)?'Проверьте адрес и пароль.':'Не удалось подключиться к аккаунту. Попробуйте ещё раз.');
async function connect(){
 if(!crypto.subtle)throw fail('insecure');
 for(const part of ['app','auth','firestore']){
  if(part==='app'?window.firebase:window.firebase?.[part])continue;
  await new Promise((ok,no)=>{
   const el=document.createElement('script');
   el.src='https://www.gstatic.com/firebasejs/10.8.0/firebase-'+part+'-compat.js';
   el.onload=ok;el.onerror=()=>no(fail('unavailable'));document.head.append(el);
  });
  if(part==='app'&&!firebase.apps.length)firebase.initializeApp(firebaseConfig);
 }
 if(!firebase.apps.length)firebase.initializeApp(firebaseConfig);
 const auth=firebase.auth();
 await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
 return auth;
}
let session=null;
function refresh(s){
 if(s!==session)return;
 document.querySelectorAll('[data-cloud-status]').forEach(node=>{
  node.textContent=s.error?message(s.error):s.dirty?'Сохранение…':'Сохранено в облаке';
  node.className=s.error?'cloud-error':s.dirty?'cloud-saving':'cloud-ok';
 });
}
async function flush(s){
 if(s.busy||session!==s)return;
 s.busy=true;
 try{
  while(s.dirty&&session===s){
   const text=s.pending,box=await seal(s,text);
   if(box.payload.length>980000)throw fail('large');
   await s.db.runTransaction(async tx=>{
    const current=(await tx.get(s.ref)).data()?.journalV3;
    if((current?.revision||0)!==s.rev)throw fail('conflict');
    tx.set(s.ref,{journalV3:box},{mergeFields:['journalV3']});
   });
   s.rev=box.revision;
   s.dirty=text!==s.pending;
   if(!s.dirty){
     s.seq++;
     try{localStorage.removeItem(s.draft)}catch{}
   }
   s.error=null;
  }
 }catch(e){s.error=e;s.notify(message(e))}
 finally{s.busy=false;refresh(s)}
}
function save(data){
 const s=session;
 if(!s)return;
 s.pending=JSON.stringify(data);s.dirty=true;s.error=null;refresh(s);
 const seq=++s.seq, savedAt=Date.now();
 seal(s,s.pending).then(box=>{
   if(seq===s.seq&&s.dirty&&session===s)localStorage.setItem(s.draft,JSON.stringify({box,savedAt}));
 }).catch(()=>{if(session===s&&s.dirty)s.notify('Не удалось сохранить черновик на устройстве. Скачайте копию.')});
 clearTimeout(s.timer);s.timer=setTimeout(()=>flush(s),230);
}
async function login({mode,email,password,old,name,groupName,empty,validate,notify}){
 const auth=await connect();
 if(mode==='reset'){await auth.sendPasswordResetEmail(email);return}
 try{
 const {user}=await (mode==='register'?auth.createUserWithEmailAndPassword(email,password):auth.signInWithEmailAndPassword(email,password));
 const db=firebase.firestore(),ref=db.collection('users').doc(user.uid);
 const box=(await ref.get({source:'server'})).data()?.journalV3;
 const salt=box?.salt||encode(random(16));
 const key=await keyFor(password,salt);
 let data;
 if(box){
  try{data=await unseal(user.uid,key,box)}
  catch{
   if(!old)throw fail('unlock');
   try{data=await unseal(user.uid,await keyFor(old,salt),box)}catch{throw fail('unlock')}
  }
  if(!validate(data))throw fail('invalid');
 }else{
  const g=empty(groupName?.trim()||'Моя группа');
  data={groups:[g],active:g.id,name:name||user.displayName||email.split('@')[0].slice(0,32),motion:true,contrast:false,seen:''};
 }
 const prefix='starostatt.draft.'+user.uid+'.';
 const drafts=[];
 try{
   for(const id of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
    try{
      const raw=localStorage.getItem(id),{box:pending,savedAt}=JSON.parse(raw);
      const draftKey=pending.salt===salt?key:await keyFor(password,pending.salt);
      const restored=await unseal(user.uid,draftKey,pending);
      if(validate(restored))drafts.push({id,savedAt,data:restored,raw});
    }catch{notify('Один из локальных черновиков не удалось открыть. Он сохранён на устройстве.')}
   }
 }catch{notify('Локальные черновики недоступны')}
 session={seq:0,drafts,draft:prefix+crypto.randomUUID(),uid:user.uid,email:user.email,auth,db,ref,key,salt,rev:box?.revision||0,dirty:false,notify};
 if(!box||old)save(data);
 return data;
 }catch(e){await auth.signOut().catch(()=>{});throw e}
}
async function logout(){
 const s=session;if(!s)return;
 if(s.busy)throw fail('unavailable');
 await s.auth.signOut();
 clearTimeout(s.timer);session=null;
}
addEventListener('beforeunload',event=>{
 if(session?.dirty){event.preventDefault();event.returnValue=''}
});
addEventListener('online',()=>{if(session?.dirty)flush(session)});
window.account={login,save,logout,message,
 drafts:()=>session?.drafts||[],
 dismissDraft(d){
   if(session?.drafts.includes(d)&&localStorage.getItem(d.id)===d.raw)localStorage.removeItem(d.id);
   session.drafts=session.drafts.filter(item=>item!==d)
 },get user(){return session&&{email:session.email,dirty:session.dirty,busy:session.busy,error:session.error}},status(){
 const s=session;
 return !s?'':s.error?'<span class="cloud-error" data-cloud-status>'+message(s.error)+'</span>':s.dirty?'<span class="cloud-saving" data-cloud-status>Сохранение…</span>':'<span class="cloud-ok" data-cloud-status>Сохранено в облаке</span>'
}};
})();
