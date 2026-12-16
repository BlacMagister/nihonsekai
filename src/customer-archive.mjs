// Read-only archive; never return session tokens, credentials or receipt IDs.
// Page size is intentionally small to bound large progress records.
import {POINTS_EXPR,POINTS_JOIN,POINTS_AT} from './quiz-points.mjs';
export async function customerArchivePage({sql,cursor,admins,pointsEnabled,getSettings}){
 const exclude=admins.length?' AND LOWER(TRIM(u.email)) NOT IN ('+admins.map(()=>'?').join(',')+')':'';
 const fields=pointsEnabled?POINTS_EXPR+' AS points,'+POINTS_AT+' AS pointsAt':'NULL AS points,NULL AS pointsAt';
 const rows=(await sql('SELECT u.email,u.name,u.best,u.banned,u.at,'+fields+',pr.data AS progress FROM users u'+(pointsEnabled?POINTS_JOIN:' ')+'LEFT JOIN progress pr ON pr.email=u.email WHERE u.email>?'+exclude+' ORDER BY u.email LIMIT 21',cursor,...admins).all()).results;
 const page=rows.slice(0,20),settings=page.length?(await getSettings(page.map(x=>x.email))).entries:[];
 const map=new Map(settings.map(x=>[x.email,x]));
 const customers=page.map(x=>{
  const p=map.get(x.email);
  if(!p)throw Error('Metadata akun belum lengkap');
  // Preserve raw JSON exactly, including legacy properties and hard-card keys.
  return {email:x.email,name:x.name,best:x.best,banned:!!x.banned,expiresAt:p.until??null,username:p.username??null,points:x.points,pointsAt:x.pointsAt,scoreAt:x.at,progress:x.progress??null};
 });
 return {archiveVersion:1,pointsEnabled,customers,nextCursor:rows.length>20?page.at(-1).email:null};
}
