// Full learning archive is intentionally export/inspection only. Never silently
// treat an extended archive as a complete restore or overwrite existing accounts.
export const LEARNING_FORMAT='nihonsekai-learning-archive';
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const stamp=v=>v===null||integer(v,0,253402300799);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
export function validateLearningArchive(d){
 if(!object(d)||d.format!==LEARNING_FORMAT||d.version!==1||typeof d.pointsEnabled!=='boolean'||typeof d.createdAt!=='string'||!Number.isFinite(Date.parse(d.createdAt))||!Array.isArray(d.customers)||d.customers.length>50000)throw Error('Format arsip belajar tidak valid.');
 const seen=new Set();
 for(const r of d.customers){
  if(!object(r)||Object.keys(r).length!==10||!['email','name','best','banned','expiresAt','username','points','pointsAt','scoreAt','progress'].every(k=>Object.hasOwn(r,k))||typeof r.email!=='string'||r.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)||typeof r.name!=='string'||r.name.length>120||!integer(r.best,0,613)||typeof r.banned!=='boolean'||!stamp(r.expiresAt)||!(r.username===null||typeof r.username==='string'&&/^[a-z0-9_]{3,24}$/.test(r.username))||!(d.pointsEnabled?integer(r.points,0,Number.MAX_SAFE_INTEGER):r.points===null)||!stamp(r.pointsAt)||!stamp(r.scoreAt)||!(r.progress===null||typeof r.progress==='string'&&r.progress.length<=100000))throw Error('Ada data arsip belajar yang tidak valid.');
  const email=r.email.trim().toLowerCase();if(seen.has(email))throw Error('Email ganda dalam arsip.');seen.add(email);
 }
 return d;
}
export async function fetchLearningArchive(fetcher=fetch){
 let cursor=null,pointsEnabled=null;const customers=[],seen=new Set();
 do{
  const r=await fetcher('/api/admin/learning-archive'+(cursor===null?'':'?'+new URLSearchParams({cursor})),{credentials:'same-origin',cache:'no-store'});
  if(!r.ok)throw Error('Arsip belajar gagal dimuat. Tidak ada file parsial.');
  const d=await r.json();
  if(d.archiveVersion!==1||typeof d.pointsEnabled!=='boolean'||!Array.isArray(d.customers)||d.customers.length>20||!(d.nextCursor===null||typeof d.nextCursor==='string')||pointsEnabled!==null&&pointsEnabled!==d.pointsEnabled)throw Error('Respons arsip berubah. Coba lagi.');
  pointsEnabled=d.pointsEnabled;customers.push(...d.customers);
  if(customers.length>50000)throw Error('Arsip terlalu besar.');
  cursor=d.nextCursor;if(cursor!==null){if(!cursor||seen.has(cursor))throw Error('Halaman berulang.');seen.add(cursor);}
 }while(cursor!==null);
 return validateLearningArchive({format:LEARNING_FORMAT,version:1,pointsEnabled,createdAt:new Date().toISOString(),customers});
}
