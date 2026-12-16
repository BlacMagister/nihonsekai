import {fetchLearningArchive,validateLearningArchive,LEARNING_FORMAT} from './learning-archive.mjs';
import {sealArchive,openArchive,savedKey,rememberKey,getOrCreateKey,validateRecoveryKey} from './admin-recovery-key.mjs';
// Encrypted customer roster. Only ciphertext is downloaded; the passphrase never leaves the browser.
export const FORMAT='nihonsekai-customer-roster';
const VERSION=1, ITERATIONS=600000, MAX_ROWS=50000, MAX_BYTES=20*1024*1024;
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,n)=>record(v)&&Object.keys(v).length===n.length&&n.every(k=>Object.hasOwn(v,k));
const canonical=s=>s.trim().toLowerCase();
const passwordOK=p=>{if(typeof p!=='string'||p.length<12||p.length>512)throw Error('Gunakan frasa sandi 12–512 karakter.');};
const b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const unb64=s=>{if(typeof s!=='string'||s.length>MAX_BYTES*2||!/^[A-Za-z0-9+/]+={0,2}$/.test(s)||s.length%4!==0)throw Error('Format backup tidak valid.');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));};
export function roster(rows,createdAt=new Date().toISOString()){
 if(!Array.isArray(rows)||rows.length>MAX_ROWS)throw Error('Jumlah anggota melebihi batas 50.000.');
 const seen=new Set();
 const customers=rows.map(r=>{
  if(!record(r)||typeof r.email!=='string'||r.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(canonical(r.email))||typeof r.name!=='string'||r.name.length>120||!Number.isSafeInteger(r.best)||r.best<0||r.best>613||![0,1,false,true].includes(r.banned)||!(r.expiresAt===null||(Number.isSafeInteger(r.expiresAt)&&r.expiresAt>0&&r.expiresAt<=253402300799)))throw Error('Ada data anggota di luar format. Backup dibatalkan agar tidak kehilangan data.');
  const email=canonical(r.email);if(seen.has(email))throw Error('Email ganda ditemukan. Backup dibatalkan.');seen.add(email);
  return {email,name:r.name,best:r.best,banned:!!r.banned,expiresAt:r.expiresAt};
 });
 if(typeof createdAt!=='string'||!Number.isFinite(Date.parse(createdAt)))throw Error('Tanggal backup tidak valid.');
 return {format:FORMAT,version:VERSION,createdAt,customers};
}
export function validateRoster(d){
 if(!keys(d,['format','version','createdAt','customers'])||d.format!==FORMAT||d.version!==VERSION||!Array.isArray(d.customers)||!d.customers.every(r=>keys(r,['email','name','best','banned','expiresAt'])&&typeof r.banned==='boolean'))throw Error('Format daftar pelanggan tidak didukung.');
 return roster(d.customers,d.createdAt);
}
async function derive(p,salt){passwordOK(p);const m=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},m,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
const aad=enc.encode(FORMAT+':'+VERSION);
export async function encryptRoster(d,p){
 const bytes=enc.encode(JSON.stringify(validateRoster(d)));if(bytes.length>MAX_BYTES/2)throw Error('Data terlalu besar.');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await derive(p,salt);
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,bytes));
 return JSON.stringify({format:FORMAT,version:VERSION,kdf:'PBKDF2-SHA256',iterations:ITERATIONS,cipher:'AES-256-GCM',salt:b64(salt),iv:b64(iv),data:b64(cipher)});
}
export async function decryptRoster(text,p){
 if(typeof text!=='string'||enc.encode(text).length>MAX_BYTES)throw Error('File terlalu besar.');
 let f;try{f=JSON.parse(text);}catch(_){throw Error('File bukan JSON valid.');}
 if(!keys(f,['format','version','kdf','iterations','cipher','salt','iv','data'])||f.format!==FORMAT||f.version!==VERSION||f.kdf!=='PBKDF2-SHA256'||f.iterations!==ITERATIONS||f.cipher!=='AES-256-GCM')throw Error('Format backup tidak didukung.');
 const salt=unb64(f.salt),iv=unb64(f.iv),cipher=unb64(f.data);if(salt.length!==16||iv.length!==12||cipher.length<16)throw Error('File backup rusak.');
 let raw;try{raw=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},await derive(p,salt),cipher);}catch(_){throw Error('Frasa sandi salah atau file rusak.');}
 return validateRoster(JSON.parse(dec.decode(raw)));
}
export async function fetchRoster(fetcher=fetch){
 const rows=[],seen=new Set(),visited=new Set();let cursor=null;
 do{
  const r=await fetcher('/api/admin/users'+(cursor===null?'':'?'+new URLSearchParams({cursor})),{credentials:'same-origin',cache:'no-store'});
  if(!r.ok)throw Error('Daftar pelanggan gagal dimuat atau sesi berakhir. Tidak ada file parsial dibuat.');
  const d=await r.json();if(d.accessVersion!==1||!Array.isArray(d.users)||d.users.length>60||!(d.nextCursor===null||typeof d.nextCursor==='string'))throw Error('Respons daftar tidak valid.');
  for(const u of d.users){if(!record(u)||typeof u.email!=='string'||seen.has(canonical(u.email)))throw Error('Daftar berubah saat dibaca. Coba lagi.');seen.add(canonical(u.email));rows.push(u);if(rows.length>MAX_ROWS)throw Error('Jumlah anggota melebihi batas backup.');}
  cursor=d.nextCursor;if(cursor!==null){if(!cursor||visited.has(cursor))throw Error('Halaman berulang. Backup dibatalkan.');visited.add(cursor);}
 }while(cursor!==null);
 return roster(rows);
}
export function compareRoster(backup,live){
 const old=validateRoster(backup),existing=new Set(validateRoster(live).customers.map(r=>r.email));
 const missing=old.customers.filter(r=>!existing.has(r.email));
 return {total:old.customers.length,existing:old.customers.length-missing.length,missing};
}
export async function importMissing(rows,fetcher=fetch,onProgress=()=>{}){
 let imported=0,skipped=0;
 for(const customer of rows){
  try{
   const r=await fetcher('/api/admin/import-customer',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({customer})});
   if(!r.ok)throw Error('import');const d=await r.json();
   if(d.status==='imported')imported++;else if(d.status==='skipped')skipped++;else throw Error('response');
  }catch(_){return {imported,skipped,remaining:rows.length-imported-skipped,stopped:true};}
  onProgress({imported,skipped,total:rows.length});
 }
 return {imported,skipped,remaining:0,stopped:false};
}
export function initCustomerBackup(){
 const $=id=>document.getElementById(id),root=$('customer-backup');if(!root)return;
 const status=$('backup-status'),exp=$('backup-export'),preview=$('backup-preview'),restore=$('backup-import'),file=$('backup-file'),keyFile=$('backup-key-file'),keyExport=$('backup-key-export'),fullExport=$('backup-learning-export');
 let busy=false,pending=null;
 const message=(v,bad=false)=>{status.textContent=v;status.dataset.error=String(bad);};
 const invalidate=()=>{pending=null;restore.disabled=true;};
 file.addEventListener('change',invalidate);keyFile.addEventListener('change',invalidate);
 const run=async fn=>{
  if(busy)return;busy=true;exp.disabled=preview.disabled=restore.disabled=keyExport.disabled=fullExport.disabled=true;file.disabled=keyFile.disabled=true;root.setAttribute('aria-busy','true');
  try{await fn();}catch(e){message(e instanceof Error?e.message:'Operasi gagal.',true);}
  finally{busy=false;exp.disabled=preview.disabled=keyExport.disabled=fullExport.disabled=false;restore.disabled=!pending?.length;file.disabled=keyFile.disabled=false;root.setAttribute('aria-busy','false');}
 };
 const download=(text,name)=>{
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 };
 keyExport.addEventListener('click',()=>run(async()=>{
  invalidate();const key=await savedKey();
  if(!key)throw Error('Belum ada kunci. Unduh backup terlebih dahulu.');
  if(!confirm('Unduh kunci pemulihan? Siapa pun yang memiliki kunci dan file backup dapat membaca data pelanggan. Simpan terpisah dan jangan bagikan.'))return;
  download(JSON.stringify(key),'nihonsekai-kunci-'+key.id.slice(0,12)+'.nskey.json');
  message('Kunci disiapkan untuk diunduh. Simpan terpisah dari file backup.');
 }));
 exp.addEventListener('click',()=>run(async()=>{
  invalidate();message('Mengambil seluruh daftar dan mengenkripsi…');
  const snapshot=await fetchRoster(),key=await getOrCreateKey(),encrypted=await sealArchive(snapshot,key);
  download(encrypted,'nihonsekai-pelanggan-'+new Date().toISOString().replace(/[:.]/g,'-')+'.nsbackup.json');
  message(snapshot.customers.length+' anggota disiapkan untuk diunduh. Unduh juga kunci pemulihan dan simpan di tempat terpisah.');
 }));
 fullExport.addEventListener('click',()=>run(async()=>{
  invalidate();message('Mengambil arsip belajar lengkap dan mengenkripsi…');
  const snapshot=await fetchLearningArchive(),key=await getOrCreateKey(),encrypted=await sealArchive(snapshot,key);
  download(encrypted,'nihonsekai-arsip-belajar-'+new Date().toISOString().replace(/[:.]/g,'-')+'.nsbackup.json');
  message(snapshot.customers.length+' anggota dalam arsip belajar. '+(snapshot.pointsEnabled?'Poin kumulatif disertakan.':'Poin kumulatif belum aktif.')+' Simpan kunci secara terpisah.');
 }));
 preview.addEventListener('click',()=>run(async()=>{
  invalidate();const selected=file.files?.[0];if(!selected||selected.size>MAX_BYTES)throw Error('Pilih file backup maksimal 20 MB.');
  message('Memeriksa file dan daftar terkini…');
  const text=await selected.text();let archive;try{archive=JSON.parse(text);}catch(_){throw Error('File bukan JSON valid.');}
  let backup;
  if(archive?.format===FORMAT&&archive.version===1){
   const pass=prompt('Backup versi lama masih memakai frasa sandi. Masukkan sandi lama:');
   if(pass===null){message('Pemeriksaan dibatalkan.');return;}
   backup=await decryptRoster(text,pass);
  }else{
   if(archive?.format!==FORMAT||archive.version!==2||typeof archive.keyId!=='string'||!/^[a-f0-9]{64}$/.test(archive.keyId))throw Error('Format backup tidak didukung.');
   const selectedKey=keyFile.files?.[0];let key;
   if(selectedKey){
    if(selectedKey.size>4096)throw Error('File kunci terlalu besar.');
    key=await validateRecoveryKey(JSON.parse(await selectedKey.text()));
   }else key=await savedKey(archive.keyId);
   if(!key)throw Error('Kunci tidak ditemukan di browser ini. Pilih file kunci pemulihan yang sesuai.');
   const decoded=await openArchive(archive,key);
   if(decoded?.format===LEARNING_FORMAT){
    const full=validateLearningArchive(decoded);
    if(selectedKey){await rememberKey(key);keyFile.value='';}
    message('Arsip belajar valid: '+full.customers.length+' anggota; '+full.customers.filter(x=>x.username!==null).length+' username; '+full.customers.filter(x=>x.progress!==null).length+' progres tersimpan. '+(full.pointsEnabled?'Poin tersedia.':'Poin belum aktif.')+' Pemulihan lengkap belum tersedia; tidak ada akun yang ditimpa.');
    return;
   }
   backup=validateRoster(decoded);
   if(selectedKey){await rememberKey(key);keyFile.value='';}
  }
  const live=await fetchRoster(),result=compareRoster(backup,live);
  pending=result.missing;const expired=pending.filter(r=>r.expiresAt!==null&&r.expiresAt<=Date.now()/1000).length,blocked=pending.filter(r=>r.banned).length;
  message('Backup '+new Date(backup.createdAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB: '+result.total+' anggota; '+result.existing+' sudah terdaftar; '+pending.length+' belum terdaftar ('+expired+' kedaluwarsa, '+blocked+' diblokir). Akun yang sudah ada tidak akan diubah.');
 }));
 restore.addEventListener('click',()=>{
  if(busy||!pending?.length)return;
  if(!confirm('Pulihkan '+pending.length+' akun yang belum terdaftar? Masa aktif dan status blokir mengikuti backup. Akun yang sudah ada tetap utuh.'))return;
  run(async()=>{const rows=pending;invalidate();message('Memulihkan anggota…');const result=await importMissing(rows,fetch,p=>message('Dipulihkan '+p.imported+' · dilewati '+p.skipped+' dari '+p.total));
   file.value='';message('Dipulihkan: '+result.imported+'; dilewati: '+result.skipped+'; belum terkonfirmasi: '+result.remaining+(result.stopped?'. Proses berhenti. Periksa ulang file untuk melanjutkan dengan aman.':'. Impor selesai.'),result.stopped);
   $('refresh')?.click();
  });
 });
}
if(typeof document!=='undefined')initCustomerBackup();
