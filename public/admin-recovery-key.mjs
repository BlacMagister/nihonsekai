// Passwordless encrypted backup format v2. The random key is stored separately
// from the archive and may be exported as a recovery file by the admin.
const FORMAT='nihonsekai-customer-roster', KEY_FORMAT='nihonsekai-recovery-key';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true}),LIMIT=20*1024*1024;
const b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const unb64=s=>{if(typeof s!=='string'||s.length>LIMIT*2||s.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error('Format file tidak valid.');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));};
const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const keyId=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
export async function createRecoveryKey(){const bytes=crypto.getRandomValues(new Uint8Array(32));return {format:KEY_FORMAT,version:1,id:await keyId(bytes),key:b64(bytes)};}
export async function validateRecoveryKey(value){
 if(!exact(value,['format','version','id','key'])||value.format!==KEY_FORMAT||value.version!==1||typeof value.id!=='string'||!/^[a-f0-9]{64}$/.test(value.id))throw Error('File kunci tidak valid.');
 const raw=unb64(value.key);if(raw.length!==32||await keyId(raw)!==value.id)throw Error('File kunci rusak.');
 return {format:KEY_FORMAT,version:1,id:value.id,key:value.key};
}
const aad=id=>enc.encode(FORMAT+':2:'+id);
const aes=async k=>crypto.subtle.importKey('raw',unb64(k.key),'AES-GCM',false,['encrypt','decrypt']);
export async function sealArchive(payload,recovery){
 const k=await validateRecoveryKey(recovery),bytes=enc.encode(JSON.stringify(payload));
 if(bytes.length>LIMIT/2)throw Error('Data terlalu besar.');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(k.id),tagLength:128},await aes(k),bytes));
 return JSON.stringify({format:FORMAT,version:2,cipher:'AES-256-GCM',keyId:k.id,iv:b64(iv),data:b64(data)});
}
export async function openArchive(file,recovery){
 const k=await validateRecoveryKey(recovery);
 if(!exact(file,['format','version','cipher','keyId','iv','data'])||file.format!==FORMAT||file.version!==2||file.cipher!=='AES-256-GCM'||file.keyId!==k.id)throw Error('Kunci pemulihan tidak cocok dengan backup.');
 const iv=unb64(file.iv),data=unb64(file.data);if(iv.length!==12||data.length<16)throw Error('File backup rusak.');
 let raw;try{raw=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(k.id),tagLength:128},await aes(k),data);}catch(_){throw Error('File backup rusak atau kunci tidak cocok.');}
 return JSON.parse(dec.decode(raw));
}
const openDB=()=>new Promise((resolve,reject)=>{
 const req=indexedDB.open('ns-admin-recovery-v1',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('keys');
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('Penyimpanan kunci tidak tersedia.'));
 req.onblocked=()=>reject(Error('Tutup tab admin lain dan coba lagi.'));
});
async function transaction(mode,fn){
 const db=await openDB();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('keys',mode),store=tx.objectStore('keys');let result;
  tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(Error('Penyimpanan kunci gagal.'));
  try{fn(store,v=>{result=v;});}catch(e){tx.abort();reject(e);}
 });}finally{db.close();}
}
export async function savedKey(id){
 const k=await transaction('readonly',(s,done)=>{const r=s.get(id||'active');r.onsuccess=()=>{if(id||!r.result)done(r.result);else{const q=s.get(r.result);q.onsuccess=()=>done(q.result);}};});
 return k?validateRecoveryKey(k):null;
}
export async function rememberKey(value){
 const k=await validateRecoveryKey(value);
 await transaction('readwrite',(s,done)=>{s.put(k,k.id);s.put(k.id,'active');done(k);});return k;
}
export async function getOrCreateKey(){
 const candidate=await createRecoveryKey();
 const k=await transaction('readwrite',(s,done)=>{
  const r=s.get('active');r.onsuccess=()=>{
   if(r.result){const q=s.get(r.result);q.onsuccess=()=>{if(q.result)done(q.result);else{s.put(candidate,candidate.id);s.put(candidate.id,'active');done(candidate);}};}
   else{s.put(candidate,candidate.id);s.put(candidate.id,'active');done(candidate);}
  };
 });return validateRecoveryKey(k);
}
