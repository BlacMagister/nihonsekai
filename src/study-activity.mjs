// Server-recorded quiz activity. Fixed WIB day boundaries; only 30 days retained.
const KEY='study:daily:v1';
export const studyDay=now=>Math.floor((now+7*3600)/86400);
export function recentStudy(value,now){
 const day=studyDay(now);
 return (Array.isArray(value)?value:[]).filter(r=>r&&Number.isSafeInteger(r.day)&&r.day>=day-29&&r.day<=day&&['quizzes','answers','correct'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)&&r.correct<=r.answers).sort((a,b)=>a.day-b.day);
}
export function addStudy(value,now,score,total){
 const rows=recentStudy(value,now),day=studyDay(now);
 let r=rows.find(r=>r.day===day);
 if(!r){r={day,quizzes:0,answers:0,correct:0};rows.push(r);}
 else {r={...r};rows[rows.findIndex(x=>x.day===day)]=r;}
 r.quizzes++;r.answers+=total;r.correct+=score;
 return rows;
}
export async function studySummary(storage,now){
 return {day:studyDay(now),days:recentStudy(await storage.get(KEY),now)};
}
// Write the attempt marker and activity together, after successful grading.
// A failed cache write can be retried against the D1 receipt without double count.
export async function saveStudyCompletion(storage,attemptsKey,attempts,attempt,now,score,total){
 if(attempt.studyRecorded||!Number.isSafeInteger(attempt.startedAt)){
  await storage.put(attemptsKey,attempts);return;
 }
 const daily=addStudy(await storage.get(KEY),now,score,total);
 attempt.studyRecorded=true;
 await storage.put({[attemptsKey]:attempts,[KEY]:daily});
}
