import {saveStudyCompletion} from './study-activity.mjs';
import {recentStarts,START_LIMIT,tooFast} from './quiz-abuse.mjs';
import {validateProgress,mergeStoredProgress,revision,buildQuiz,publicQuestions,gradeAnswers,liveAttempts,findAttempt} from './learning-integrity.mjs';
import {quizData} from './quiz-data.mjs';
import {awardQuizPoints,quizReceipt,quizPointsTotal} from './quiz-points.mjs';
const KEY='quiz:attempts:v1';
const TTL=24*60*60;
const START_KEY='quiz:recent-starts:v1';
// Called only from the authenticated, per-email serialized Durable Object.
export async function handleQuiz({storage,action,email,sid,body,sql,reply,now,isAdmin=false,pointsEnabled=false}) {
  const attempts=liveAttempts(await storage.get(KEY),now);
  if(action==='/quiz-start'){
    const questions=buildQuiz(body.ids,body.mode,quizData);
    if(!questions)return reply({error:'Rentang atau mode kuis tidak valid.'},400);
    const starts=recentStarts(await storage.get(START_KEY),now);
    if(starts.length>=START_LIMIT)return reply({error:'Terlalu banyak kuis dimulai. Coba lagi dalam satu menit.'},429);
    await storage.put(START_KEY,[...starts,now]);
    const id=crypto.randomUUID();
    await storage.put(KEY,[...attempts.slice(-7),{id,sid,startedAt:now,version:pointsEnabled?2:1,correct:questions.map(q=>q.correct),counts:questions.map(q=>q.options.length),expiresAt:now+TTL}]);
    return reply({attempt:id,questions:publicQuestions(questions)});
  }
  if(action!=='/quiz-finish')return reply({error:'Tidak ditemukan'},404);
  const attempt=findAttempt(attempts,sid,body.attempt);
  if(!attempt)return reply({error:'Sesi kuis sudah berakhir. Mulai kuis baru.'},409);
  if(!pointsEnabled){
    if(attempt.version===2)return reply({error:'Penyimpanan poin sementara belum tersedia. Coba lagi.'},503);
    if(Number.isInteger(attempt.score))return reply({score:attempt.score,total:attempt.total});
    const score=gradeAnswers(attempt.correct,attempt.counts,body.answers);
    if(score===null)return reply({error:'Jawaban kuis belum lengkap atau tidak valid.'},400);
    const updated=await sql('UPDATE users SET at=CASE WHEN ?1>best THEN unixepoch() ELSE at END, best=MAX(best,?1) WHERE email=?2 AND banned=0',score,email).run();
    if(updated.meta?.changes!==1)return reply({error:'Skor belum dapat disimpan.'},409);
    attempt.score=score;attempt.total=attempt.correct.length;delete attempt.correct;delete attempt.counts;
    await saveStudyCompletion(storage,KEY,attempts,attempt,now,score,attempt.total);
    return reply({score,total:attempt.total});
  }
  if(attempt.version!==2){
    // No retroactive credit or ambiguous replay across the old scoring cutover.
    if(Number.isInteger(attempt.score))return reply({score:attempt.score,total:attempt.total,pointsEarned:0,pointsTotal:await quizPointsTotal(sql,email),legacy:true});
    return reply({error:'Sistem poin diperbarui. Mulai kuis baru.'},409);
  }
  let result=await quizReceipt(sql,email,attempt.id);
  if(!result){
    // If the DO cached a completion but the receipt is absent, fail closed.
    if(Number.isInteger(attempt.score))return reply({error:'Bukti poin belum tersedia. Hubungi admin.'},409);
    const score=gradeAnswers(attempt.correct,attempt.counts,body.answers);
    if(score===null)return reply({error:'Jawaban kuis belum lengkap atau tidak valid.'},400);
    if(tooFast(attempt,now))return reply({error:'Kuis selesai terlalu cepat. Tunggu sebentar lalu coba simpan kembali.'},429);
    result=await awardQuizPoints({sql,email,sid,isAdmin,id:attempt.id,score,total:attempt.correct.length});
    if(!result)return reply({error:'Poin belum dapat disimpan.'},409);
  }
  // The D1 receipt, not this cache, is authoritative. If this put fails,
  // the next request reads the committed receipt without awarding again.
  attempt.score=result.score;attempt.total=result.total;delete attempt.correct;delete attempt.counts;
  await saveStudyCompletion(storage,KEY,attempts,attempt,now,result.score,result.total);
  return reply(result);
}
export async function handleProgress({req,body,user,sql,reply}){
  if(!['GET','POST'].includes(req.method))return reply({error:'Metode tidak valid'},405);
  const row=await sql('SELECT data FROM progress WHERE email=?',user.email).first();
  const raw=row?.data??'{}';
  const account=(await revision('nihonsekai:progress:account:'+user.email)).slice(1,-1);
  const tag=await revision(account+'\0'+(row?'1':'0')+'\0'+raw);
  const headers={'Cache-Control':'private, no-store','ETag':tag,'X-NS-Account':account};
  if(req.method==='GET')return new Response(raw,{headers:{...headers,'Content-Type':'application/json'}});
  // A different session/account must never reuse the same browser draft or version.
  if(req.headers.get('X-NS-Account')!==account||req.headers.get('If-Match')!==tag)return reply({error:'Versi progres berubah. Muat data terbaru.'},412,headers);
  if(!validateProgress(body,quizData.length,102))return reply({error:'Struktur progres tidak valid. Data lama tidak diubah.'},400,headers);
  let data;
  try{data=mergeStoredProgress(raw,body);}catch(_){return reply({error:'Progres lama tidak dapat divalidasi. Data lama tidak diubah.'},409,headers);}
  if(new TextEncoder().encode(data).length>100000)return reply({error:'Data terlalu besar'},400,headers);
  if(data===raw&&row)return reply({},200,headers);
  // Compare-and-swap prevents concurrent or stale writes, with no schema migration.
  const result=row?await sql('UPDATE progress SET data=? WHERE email=? AND data=?',data,user.email,raw).run():await sql('INSERT OR IGNORE INTO progress(email,data) VALUES(?,?)',user.email,data).run();
  if(result.meta?.changes!==1)return reply({error:'Progres berubah di tab lain. Data lama tidak ditimpa.'},409,headers);
  return reply({},200,{...headers,'ETag':await revision(account+'\0'+'1'+'\0'+data)});
}
